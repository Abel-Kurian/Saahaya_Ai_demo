/**
 * Saves the app's records in SQLite tables, one row per record. Each table has real columns for the things
 * worth searching by, plus the complete record in `data`, so a new field on a record needs no table change.
 *
 * Pure logic: the database is passed in, so the tests run the same SQL as the phone.
 */
export type SqlValue = string | number | null;

export interface SqlDatabase {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlValue[]): Promise<unknown>;
  getAllAsync<R>(sql: string): Promise<R[]>;
  withTransactionAsync(work: () => Promise<void>): Promise<void>;
}

type Row = { id: string } & Record<string, unknown>;

/** Table name and searchable columns for each list. The column name is on the left, the record's field on the right. */
const TABLES: Record<string, { table: string; columns: Record<string, string> }> = {
  households: { table: 'households', columns: { head_name: 'headName', ward: 'ward', phone: 'phone' } },
  members: { table: 'members', columns: { household_id: 'householdId', name: 'name', dob: 'dob' } },
  schemes: { table: 'schemes', columns: { name: 'name', category: 'category' } },
  rules: { table: 'eligibility_rules', columns: { scheme_id: 'schemeId', version: 'version', active: 'active' } },
  applications: { table: 'applications', columns: { household_id: 'householdId', member_id: 'memberId', scheme_id: 'schemeId', status: 'status' } },
  chronicFollowUps: { table: 'chronic_follow_ups', columns: { household_id: 'householdId', member_id: 'memberId', next_visit: 'nextVisit' } },
  reminders: { table: 'reminders', columns: { household_id: 'householdId', member_id: 'memberId', sent_on: 'sentOn', status: 'status' } },
  grievances: { table: 'grievances', columns: { household_id: 'householdId', ward: 'ward', status: 'status' } },
  schemeAlerts: { table: 'scheme_alerts', columns: { scheme_id: 'schemeId' } },
  outbox: { table: 'outbox', columns: { entity_type: 'entityType', entity_id: 'entityId' } },
  auditLog: { table: 'audit_log', columns: { action: 'action', timestamp: 'timestamp' } },
};

const SCHEMA_VERSION = 1;

const toSql = (v: unknown): SqlValue => (v === undefined || v === null ? null : typeof v === 'boolean' ? Number(v) : typeof v === 'number' ? v : String(v));

/** Keeps the positions rows already have, so adding one to either end of a list writes one row, not all of them. */
function positions(rows: Row[], before: Map<string, { row: Row; position: number }>): number[] {
  const known = rows.map((r) => before.get(r.id)?.position);
  const first = known.findIndex((p) => p !== undefined);
  if (first < 0) return rows.map((_, i) => i);
  let last = known[first]! - first - 1;
  const out: number[] = [];
  let ended = false;
  for (const [i, p] of known.entries()) {
    if (i >= first && p === undefined) ended = true;
    // A row moved, or was put in the middle: number the whole list again.
    else if (p !== undefined && (ended || p <= last)) return rows.map((_, n) => n);
    last = p ?? last + 1;
    out.push(last);
  }
  return out;
}

export class SqlStore<T extends object> {
  private saved: Partial<T> = {};
  private rows = new Map<string, Map<string, { row: Row; position: number }>>();

  constructor(private db: SqlDatabase, private fields: (keyof T & string)[]) {}

  /** Creates the tables if they are not there yet. */
  async prepare(): Promise<void> {
    const [found] = await this.db.getAllAsync<{ user_version: number }>('PRAGMA user_version');
    if ((found?.user_version ?? 0) > SCHEMA_VERSION) throw new Error('This database was made by a newer version of the app');
    await this.db.execAsync('PRAGMA journal_mode = WAL');
    const sql = ['CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)'];
    for (const { table, columns } of Object.values(TABLES)) {
      sql.push(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY NOT NULL, position INTEGER NOT NULL, ${Object.keys(columns).join(', ')}, data TEXT NOT NULL)`);
      for (const c of Object.keys(columns).filter((k) => k.endsWith('_id') || k === 'ward' || k === 'status')) {
        sql.push(`CREATE INDEX IF NOT EXISTS ${table}_${c} ON ${table} (${c})`);
      }
    }
    await this.db.execAsync(`${sql.join(';\n')};\nPRAGMA user_version = ${SCHEMA_VERSION};`);
  }

  /** Null when nothing has been saved yet. */
  async load(): Promise<T | null> {
    const settings = await this.db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
    if (settings.length === 0) return null;
    const out: Record<string, unknown> = {};
    for (const { key, value } of settings) out[key] = JSON.parse(value);
    for (const field of this.fields) {
      const spec = TABLES[field];
      if (!spec) continue;
      const found = await this.db.getAllAsync<{ position: number; data: string }>(`SELECT position, data FROM ${spec.table} ORDER BY position`);
      const list = found.map((f) => ({ row: JSON.parse(f.data) as Row, position: f.position }));
      out[field] = list.map((l) => l.row);
      this.rows.set(field, new Map(list.map((l) => [l.row.id, l])));
    }
    this.saved = { ...out } as Partial<T>;
    return out as T;
  }

  /**
   * Writes only the rows that changed, all together: if anything fails, none of it is kept. Records are
   * replaced, never edited in place, so a changed reference means changed contents. Returns rows touched.
   */
  async save(data: T): Promise<number> {
    let touched = 0;
    const nextRows = new Map(this.rows);
    const changed = this.fields.filter((f) => !(f in this.saved) || this.saved[f] !== data[f]);
    if (changed.length === 0) return 0;
    await this.db.withTransactionAsync(async () => {
      for (const field of changed) {
        const spec = TABLES[field];
        if (!spec) {
          await this.db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [field, JSON.stringify(data[field] ?? null)]);
          touched++;
          continue;
        }
        const rows = data[field] as unknown as Row[];
        const before = this.rows.get(field) ?? new Map<string, { row: Row; position: number }>();
        const place = positions(rows, before);
        const after = new Map(rows.map((row, i) => [row.id, { row, position: place[i] }]));
        if (after.size !== rows.length) throw new Error(`Two records share an id in ${field}`);
        for (const id of before.keys()) {
          if (after.has(id)) continue;
          await this.db.runAsync(`DELETE FROM ${spec.table} WHERE id = ?`, [id]);
          touched++;
        }
        const names = ['id', 'position', ...Object.keys(spec.columns), 'data'];
        const upsert = `INSERT INTO ${spec.table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${names.slice(1).map((n) => `${n} = excluded.${n}`).join(', ')}`;
        for (const [id, { row, position }] of after) {
          const old = before.get(id);
          if (old && old.row === row && old.position === position) continue;
          await this.db.runAsync(upsert, [id, position, ...Object.values(spec.columns).map((f) => toSql(row[f])), JSON.stringify(row)]);
          touched++;
        }
        nextRows.set(field, after);
      }
    });
    this.rows = nextRows;
    this.saved = { ...this.saved, ...Object.fromEntries(changed.map((f) => [f, data[f]])) } as Partial<T>;
    return touched;
  }

  async clear(): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (const table of ['settings', ...Object.values(TABLES).map((t) => t.table)]) await this.db.runAsync(`DELETE FROM ${table}`, []);
    });
    this.saved = {};
    this.rows = new Map();
  }
}
