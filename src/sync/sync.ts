import { AppData, refreshReminders } from '../store/appData';
import { UserRole } from '../types/models';

/**
 * Keeps the phone and the server in step. The phone saves to itself first and keeps the server's last copy
 * (`base`) beside its own records. Whatever differs still has to be sent, so nothing depends on a list of
 * changes that a crash could lose. Pure logic: the connection is passed in.
 */

/** One record as the server keeps it. A dose, a document or a reading is a record of its own. */
export interface Item {
  version?: number;
  body: Record<string, unknown>;
}
/** By path: "members/mem_1" or "members/mem_1/doses/bcg". */
export type Items = Record<string, Item>;

export interface WardTotal {
  ward: string;
  families: number;
  people: number;
  openApplications: number;
  openGrievances: number;
}

export interface ServerState {
  accountId: string;
  username: string;
  role: UserRole;
  base: Items;
  /** Facts that this person and someone else both changed. Not sent until the person chooses. */
  clashes: Record<string, { theirs: Item; fields: string[] }>;
  /** Changes the server refused, and why. They stay on the phone. */
  problems: Record<string, string>;
  syncedAt?: string;
  wardTotals?: WardTotal[];
}

export const newServerState = (a: { id: string; username: string; role: UserRole }): ServerState =>
  ({ accountId: a.id, username: a.username, role: a.role, base: {}, clashes: {}, problems: {} });

const HOUSEHOLD = ['headName', 'areaType', 'rationCardType', 'incomeBand', 'incomeUpTo1Lakh', 'landCents', 'houseType', 'hasLpg', 'hasPmJaySecc', 'phone', 'phoneOwner', 'preferredLanguage', 'smsConsent', 'dataConsent', 'consentDate'];
const MEMBER = [
  'householdId', 'name', 'dob', 'gender', 'maritalStatus', 'relationToHead', 'casteCategory', 'isFisherFamily', 'occupation', 'monthlyIncome', 'isTaxPayer', 'hasEpfEsi', 'hasServicePension', 'onOtherPension',
  'disabilityType', 'disabilityPct', 'isBedridden', 'carerName', 'isPregnant', 'edd', 'livingChildrenCount', 'secondChildIsGirl', 'institutionalDeliveryPlanned', 'chronicConditions', 'isStudying',
  'educationLevel', 'courseLevel', 'schemesReceived',
];
const GRIEVANCE = ['householdId', 'applicationId', 'category', 'text'];
/** Decided by the server, so shown but never sent. */
const SERVER_DECIDES: Record<string, string[]> = { households: ['ward', 'panchayat'], grievances: ['ward', 'status', 'assignedTo', 'createdAt', 'closedOn', 'resolution'] };
/** Lists that hang off a person: the server's name, the app's name, and what tells two entries apart. */
const LISTS = [
  { name: 'documents', field: 'documents', key: 'type' },
  { name: 'doses', field: 'doses', key: 'doseId' },
  { name: 'visits', field: 'ancVisits', key: 'visitNo' },
];

type Rec = Record<string, unknown>;
const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
/** "Not asked", an empty box and an empty list all mean the same thing. */
const facts = (r: Rec, fields: string[] = Object.keys(r)): Rec => Object.fromEntries(fields.filter((f) => !isBlank(r[f])).map((f) => [f, r[f]]));

/** The same text for the same contents, whatever order the facts are in. */
const text = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? '';
const same = (a: Item | undefined, b: Item | undefined) => text(a?.body) === text(b?.body);

interface Records {
  households?: Rec[];
  members?: Rec[];
  followUps?: Rec[];
  applications?: Rec[];
  grievances?: Rec[];
}
/** What GET /records sends. */
export interface Pulled extends Records {
  people?: Rec[];
  schemes: Rec[];
  rules: Rec[];
  wardTotals?: WardTotal[];
}

function toItems(r: Records): Items {
  const out: Items = {};
  const put = (kind: string, row: Rec, fields: string[]) => {
    out[`${kind}/${row.id}`] = { version: row.version as number | undefined, body: facts(row, [...fields, ...(SERVER_DECIDES[kind] ?? [])]) };
  };
  for (const h of r.households ?? []) put('households', h, HOUSEHOLD);
  for (const m of r.members ?? []) {
    put('members', m, MEMBER);
    for (const l of LISTS) for (const row of (m[l.field] as Rec[] | undefined) ?? []) out[`members/${m.id}/${l.name}/${row[l.key]}`] = { body: facts(row) };
  }
  for (const f of r.followUps ?? []) {
    put('follow-ups', f, ['memberId', 'nextVisit', 'refillDue']);
    for (const row of (f.readings as Rec[] | undefined) ?? []) if (row.id) out[`members/${f.memberId}/readings/${row.id}`] = { body: facts(row) };
  }
  for (const a of r.applications ?? []) put('applications', a, ['householdId', 'memberId', 'schemeId', 'status', 'renewOn', 'history']);
  for (const g of r.grievances ?? []) put('grievances', g, GRIEVANCE);
  return out;
}

const mineOf = (d: AppData): Items => toItems({ ...(d as unknown as Records), followUps: d.chronicFollowUps as unknown as Rec[] });

/** The Health Inspector is sent people without their welfare details. The care screens need no more than this. */
function fromServer(p: Pulled): Items {
  if (!p.people) return toItems(p);
  const homes = new Map(p.people.map((x) => [x.householdId, { id: x.householdId, headName: x.headName, phone: x.phone, ward: x.ward }]));
  return toItems({ ...p, households: [...homes.values()], members: p.people });
}

/** Uses the record already held when nothing in it changed, so only real changes are written to the phone. */
function keep<T extends { id: string }>(old: T[], next: T[]): T[] {
  const known = new Map(old.map((r) => [r.id, r]));
  const out = next.map((r) => (known.has(r.id) && text(known.get(r.id)) === text(r) ? known.get(r.id)! : r));
  return out.length === old.length && out.every((r, i) => r === old[i]) ? old : out;
}

/** Puts the items back into the app's own lists. */
function withItems(d: AppData, items: Items, today: string): AppData {
  const lists: Record<string, Rec[]> = { households: [], members: [], 'follow-ups': [], applications: [], grievances: [] };
  const inside = new Map<string, Rec[]>();
  for (const [key, { body }] of Object.entries(items)) {
    const [kind, id, list] = key.split('/');
    if (!list) lists[kind].push({ id, ...body });
    else inside.set(`${id}/${list}`, [...(inside.get(`${id}/${list}`) ?? []), body]);
  }
  const home = new Map(lists.members.map((m) => [m.id, m.householdId]));
  const updated = new Map(d.households.map((h) => [h.id, h.updatedAt]));
  const next = {
    households: lists.households.map((h) => ({ phone: '', phoneOwner: '', ...h, updatedAt: updated.get(h.id as string) ?? '', syncStatus: 'synced' })),
    // The server never holds Aadhaar digits, so with a server the phone does not keep them either.
    members: lists.members.map((m) => ({
      disabilityType: '', chronicConditions: [], schemesReceived: [], ...m, aadhaarLast4: '', ...Object.fromEntries(LISTS.map((l) => [l.field, inside.get(`${m.id}/${l.name}`) ?? []])),
    })),
    chronicFollowUps: lists['follow-ups'].map((f) => ({ ...f, householdId: home.get(f.memberId) ?? '', readings: (inside.get(`${f.memberId}/readings`) ?? []).sort((a, b) => (String(a.on) < String(b.on) ? -1 : 1)) })),
    applications: lists.applications.map((a) => ({ history: [], ...a })),
    grievances: lists.grievances,
  } as unknown as Pick<AppData, 'households' | 'members' | 'chronicFollowUps' | 'applications' | 'grievances'>;
  return refreshReminders(
    {
      ...d,
      households: keep(d.households, next.households), members: keep(d.members, next.members), chronicFollowUps: keep(d.chronicFollowUps, next.chronicFollowUps),
      applications: keep(d.applications, next.applications), grievances: keep(d.grievances, next.grievances),
    },
    today
  );
}

/** Takes in the server's copy. Facts changed on only one side are combined; a fact changed on both waits for the person. */
export function merge(d: AppData, pulled: Pulled, today: string): AppData {
  const server = d.server!;
  const theirs = fromServer(pulled);
  const mine = mineOf(d);
  const base: Items = {};
  const out: Items = {};
  const clashes: ServerState['clashes'] = {};

  // Two phones may both have started a follow-up for the same person. There can only be one, so the server's is used.
  const followed = new Set(Object.entries(theirs).filter(([k]) => k.startsWith('follow-ups/')).map(([, i]) => i.body.memberId));
  for (const k of Object.keys(mine)) if (k.startsWith('follow-ups/') && !server.base[k] && !theirs[k] && followed.has(mine[k].body.memberId)) delete mine[k];

  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(server.base)])) {
    const [b, m, t] = [server.base[key], mine[key], theirs[key]];
    if (t) base[key] = t;
    if (same(m, b)) {
      if (t) out[key] = t;
    } else if (!t) {
      // Gone from the server, or never there. This person's change is kept, and the server says if it can't be.
      if (m) out[key] = m;
      if (b && m && !key.split('/')[2]) base[key] = b;
    } else if (!m) {
      // Removed here. If someone else changed it meanwhile, theirs stays.
      if (!same(t, b) && !key.startsWith('follow-ups/')) out[key] = t;
    } else {
      const body: Rec = {};
      const fields: string[] = [];
      for (const f of new Set([...Object.keys(m.body), ...Object.keys(t.body), ...Object.keys(b?.body ?? {})])) {
        const [bv, mv, tv] = [b?.body[f], m.body[f], t.body[f]];
        const decided = SERVER_DECIDES[key.split('/')[0]]?.includes(f);
        const clash = !decided && text(mv) !== text(bv) && text(tv) !== text(bv) && text(mv) !== text(tv);
        if (clash) fields.push(f);
        body[f] = decided || text(mv) === text(bv) ? tv : mv;
      }
      out[key] = { body: facts(body) };
      if (fields.length) {
        clashes[key] = { theirs: t, fields };
        if (b) base[key] = b;
        else delete base[key];
      }
    }
  }
  const next = withItems({ ...d, server: { ...server, base, clashes, wardTotals: pulled.wardTotals } }, out, today);
  const waiting = new Set(changes(next).map((c) => c.key));
  return {
    ...next,
    schemes: keep(d.schemes, pulled.schemes as unknown as AppData['schemes']),
    rules: keep(d.rules, pulled.rules as unknown as AppData['rules']),
    server: { ...next.server!, problems: Object.fromEntries(Object.entries(server.problems).filter(([k]) => waiting.has(k))) },
  };
}

/** Settles a clash with this person's answer or the other person's. */
export function settle(d: AppData, key: string, choice: 'mine' | 'theirs', today: string): AppData {
  const clash = d.server?.clashes[key];
  if (!clash) return d;
  const { [key]: _done, ...clashes } = d.server!.clashes;
  const items = mineOf(d);
  if (choice === 'theirs') items[key] = { body: facts({ ...items[key].body, ...Object.fromEntries(clash.fields.map((f) => [f, clash.theirs.body[f]])) }) };
  return withItems({ ...d, server: { ...d.server!, clashes, base: { ...d.server!.base, [key]: clash.theirs } } }, items, today);
}

export interface Change {
  key: string;
  method: 'PUT' | 'POST' | 'DELETE';
  path: string;
  body?: Rec;
  /** What the server will hold afterwards. Nothing after a removal. */
  item?: Item;
}

/** A family goes before its people, and people before what is recorded about them. */
const ORDER = ['households', 'members', 'follow-ups', 'applications', 'grievances'];
const order = (key: string) => ORDER.indexOf(key.split('/')[0]) + (key.split('/')[2] ? 0.5 : 0);

/** Everything on this phone that the server does not have yet. */
export function changes(d: AppData): Change[] {
  const server = d.server;
  if (!server) return [];
  const mine = mineOf(d);
  const out: Change[] = [];
  for (const key of new Set([...Object.keys(mine), ...Object.keys(server.base)])) {
    const [b, m] = [server.base[key], mine[key]];
    if (same(m, b) || server.clashes[key]) continue;
    const [kind, id, list, ...rest] = key.split('/');
    if (!m) {
      // Readings are never removed, and nor are families, people or applications.
      if (list ? list !== 'readings' : kind === 'follow-ups') out.push({ key, method: 'DELETE', path: list ? `/members/${id}/${list}/${encodeURIComponent(rest.join('/'))}` : `/${key}` });
    } else if (list) {
      out.push({ key, method: 'PUT', path: `/members/${id}/${list}`, body: m.body, item: m });
    } else if (kind === 'grievances') {
      if (!b) out.push({ key, method: 'POST', path: '/grievances', body: { id, ...facts(m.body, GRIEVANCE) }, item: m });
    } else {
      const body = Object.fromEntries(Object.entries(m.body).filter(([f]) => !SERVER_DECIDES[kind]?.includes(f)));
      if (kind === 'members') Object.assign(body, { chronicConditions: body.chronicConditions ?? [], schemesReceived: body.schemesReceived ?? [] });
      out.push({ key, method: 'PUT', path: `/${key}`, body: { ...body, version: b?.version }, item: m });
    }
  }
  return out.sort((x, y) => order(x.key) - order(y.key));
}

/** How much on this phone the server does not have, counting what still needs the person's answer. */
export const unsent = (d: AppData): number => changes(d).length + Object.keys(d.server?.clashes ?? {}).length;

function sent(d: AppData, c: Change, version?: number): AppData {
  const base = { ...d.server!.base };
  const { [c.key]: _done, ...problems } = d.server!.problems;
  if (c.item) base[c.key] = { ...c.item, version };
  else delete base[c.key];
  return { ...d, server: { ...d.server!, base, problems } };
}

/** Status 0 means the server could not be reached. */
export type Send = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: Rec }>;
export type SyncResult = 'done' | 'offline' | 'signed_out';

/** Fetches, combines, then sends. If someone saves in between, it starts again. */
export async function sync(read: () => AppData, change: (f: (d: AppData) => AppData) => void, send: Send, today: () => string): Promise<SyncResult> {
  const failed = (status: number): SyncResult | null => (status === 401 ? 'signed_out' : status === 0 || status === 429 || status >= 500 ? 'offline' : null);
  for (let round = 0; round < 3; round++) {
    const pulled = await send('GET', '/records');
    if (pulled.status !== 200) return failed(pulled.status) ?? 'offline';
    change((d) => merge(d, pulled.body as unknown as Pulled, today()));
    let again = false;
    for (const c of changes(read())) {
      const r = await send(c.method, c.path, c.body);
      const stop = failed(r.status);
      if (stop) return stop;
      // A removal that is already gone is what was wanted.
      if (r.status === 200 || (c.method === 'DELETE' && r.status === 404)) change((d) => sent(d, c, r.body.version as number | undefined));
      else if (r.status === 409 && round < 2) again = true;
      else change((d) => ({ ...d, server: { ...d.server!, problems: { ...d.server!.problems, [c.key]: String(r.body.error) } } }));
    }
    if (!again) break;
  }
  change((d) => ({ ...d, server: { ...d.server!, syncedAt: new Date().toISOString() } }));
  return 'done';
}
