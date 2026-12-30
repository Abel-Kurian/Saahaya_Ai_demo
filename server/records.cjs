/** Turns the app's records into table rows and back. Nothing here decides who may do what; PostgreSQL does. */
const { findField, OPERATORS_BY_KIND } = require('../.build/engine/fields.js');

class Refused extends Error {
  constructor(status, error, extra) {
    super(error);
    this.status = status;
    this.body = { error, ...extra };
  }
}

/** The app's name for each fact, and its column. */
const HOUSEHOLD = {
  headName: 'head_name', areaType: 'area_type', rationCardType: 'ration_card', incomeBand: 'income_band', incomeUpTo1Lakh: 'income_up_to_1_lakh', landCents: 'land_cents',
  houseType: 'house_type', hasLpg: 'has_lpg', hasPmJaySecc: 'has_pmjay_secc', phone: 'phone', phoneOwner: 'phone_owner', preferredLanguage: 'language', smsConsent: 'sms_consent',
  dataConsent: 'data_consent', consentDate: 'consent_date',
};
const MEMBER = {
  householdId: 'household_id', name: 'name', dob: 'dob', gender: 'gender', maritalStatus: 'marital_status', relationToHead: 'relation', casteCategory: 'caste', isFisherFamily: 'is_fisher_family',
  occupation: 'occupation', monthlyIncome: 'monthly_income', isTaxPayer: 'is_tax_payer', hasEpfEsi: 'has_epf_esi', hasServicePension: 'has_service_pension', onOtherPension: 'on_other_pension',
  disabilityType: 'disability_type', disabilityPct: 'disability_pct', isBedridden: 'is_bedridden', carerName: 'carer_name', isPregnant: 'is_pregnant', edd: 'due_date',
  livingChildrenCount: 'living_children', secondChildIsGirl: 'second_child_is_girl', institutionalDeliveryPlanned: 'hospital_delivery_planned', chronicConditions: 'chronic_conditions',
  isStudying: 'is_studying', educationLevel: 'education_level', courseLevel: 'course', schemesReceived: 'schemes_received',
};
const FOLLOW_UP = { memberId: 'member_id', nextVisit: 'next_visit', refillDue: 'refill_due' };
const APPLICATION = { householdId: 'household_id', memberId: 'member_id', schemeId: 'scheme_id', status: 'status', renewOn: 'renew_on' };
const SCHEME = {
  name: 'name', nameMl: 'name_ml', level: 'level', category: 'category', benefit: 'benefit', benefitMl: 'benefit_ml', monthlyValueInr: 'monthly_value_inr', perHousehold: 'per_household',
  isSocialPension: 'is_social_pension', noApplication: 'no_application', renewalMonths: 'renewal_months', whereToApply: 'where_to_apply', availability: 'availability', statusNote: 'status_note',
  statusNoteMl: 'status_note_ml', lastChecked: 'last_checked',
};
const GRIEVANCE = { householdId: 'household_id', applicationId: 'application_id', category: 'category', text: 'body', status: 'status', assignedTo: 'assigned_to', createdAt: 'created_on', closedOn: 'closed_on', resolution: 'resolution' };

const VERSIONED = {
  households: { table: 'households', fields: HOUSEHOLD, onAdd: { ward_id: 'my_ward()', panchayat_id: 'my_panchayat()' } },
  members: { table: 'members', fields: MEMBER, onAdd: {} },
  'follow-ups': { table: 'follow_ups', fields: FOLLOW_UP, onAdd: {} },
  applications: { table: 'applications', fields: APPLICATION, onAdd: { panchayat_id: 'my_panchayat()' } },
};

const STAGES = ['recommended', 'applied', 'verified', 'sanctioned', 'paid'];

/** Lists that hang off a person. Sending the same entry twice stores it once. */
const LISTS = {
  documents: { table: 'member_documents', key: 'type', fields: { type: 'type', certificateNo: 'certificate_no', validUntil: 'valid_until', source: 'source', addedOn: 'added_on' } },
  doses: { table: 'vaccine_doses', key: 'dose_id', fields: { doseId: 'dose_id', givenOn: 'given_on' } },
  visits: { table: 'pregnancy_visits', key: 'visit_no', fields: { visitNo: 'visit_no', doneOn: 'done_on' } },
  readings: { table: 'readings', key: 'id', addOnly: true, fields: { id: 'id', on: 'taken_on', systolic: 'systolic', diastolic: 'diastolic', sugar: 'sugar', note: 'note' } },
};

const isRecord = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

const DATES = ['dob', 'due_date', 'consent_date', 'next_visit', 'refill_due', 'renew_on', 'last_checked', 'valid_until', 'added_on', 'given_on', 'done_on', 'taken_on'];
const AMOUNTS = ['land_cents', 'monthly_income', 'monthly_value_inr'];
const SEVERAL = ['chronic_conditions', 'schemes_received'];

/** PostgreSQL would read "yesterday" as a date and "NaN" as an amount, so these are checked first. */
function checkValue(column, v) {
  if (v === null || v === undefined) return;
  const good = DATES.includes(column) ? typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    : AMOUNTS.includes(column) ? typeof v === 'number'
    : SEVERAL.includes(column) ? Array.isArray(v) && v.every((x) => typeof x === 'string')
    : typeof v !== 'object' && String(v).length <= 2000;
  if (!good) throw new Refused(400, 'bad_value');
}

/** Checks for facts the server does not know, so a mistake is never dropped quietly. */
function columnsOf(fields, body, also = []) {
  if (!isRecord(body)) throw new Refused(400, 'bad_request');
  const unknown = Object.keys(body).filter((k) => !Object.hasOwn(fields, k) && !also.includes(k));
  if (unknown.length) throw new Refused(400, 'unknown_fields', { fields: unknown });
  // A fact that was left out means "not asked", so it is stored as NULL and never kept from before.
  return Object.entries(fields).map(([k, column]) => {
    checkValue(column, body[k] === '' ? null : body[k]);
    return [column, body[k] === undefined || body[k] === '' ? null : body[k]];
  });
}

/** A table row as the app's record. Facts that were not asked are left out, as the app expects. */
function toRecord(fields, row, keep = ['id', 'version']) {
  const out = {};
  for (const k of keep) if (row[k] !== undefined) out[k] = row[k];
  for (const [k, column] of Object.entries(fields)) if (row[column] !== null && row[column] !== undefined) out[k] = row[column];
  return out;
}

/** Saves a whole record. `version` is the one the phone last saw; none means it is new. */
async function save(db, kind, id, body) {
  const { table, fields, onAdd } = VERSIONED[kind];
  const columns = columnsOf(fields, body, ['version', 'history']);
  const values = columns.map(([, v]) => v);
  const names = columns.map(([c]) => c);
  let done;
  if (body.version === undefined) {
    const extra = Object.entries(onAdd);
    done = await db.query(
      `insert into ${table} (id, ${[...names, ...extra.map(([c]) => c)].join(', ')}) values ($1, ${[...names.map((_, i) => `$${i + 2}`), ...extra.map(([, f]) => f)].join(', ')})
       on conflict (id) do nothing returning version`, [id, ...values]);
  } else {
    if (!Number.isInteger(body.version)) throw new Refused(400, 'bad_request');
    done = await db.query(`update ${table} set ${names.map((c, i) => `${c} = $${i + 3}`).join(', ')} where id = $1 and version = $2 returning version`, [id, body.version, ...values]);
  }
  if (done.rowCount === 0) {
    const { rows } = await db.query(`select * from ${table} where id = $1`, [id]);
    if (!rows[0] && body.version !== undefined) throw new Refused(404, 'not_found');
    // Someone else changed it first. The phone gets their copy, so nobody's work is lost without being seen.
    throw new Refused(409, 'changed_by_someone_else', rows[0] && { current: toRecord(fields, rows[0]) });
  }
  if (kind === 'applications') {
    if (!Array.isArray(body.history)) throw new Refused(400, 'bad_request');
    for (const step of body.history) {
      checkValue('done_on', step?.on);
      await db.query(
        'insert into application_steps values ($1, $2, $3) on conflict (application_id, status) do update set reached_on = excluded.reached_on where application_steps.reached_on <> excluded.reached_on', [id, step?.status, step?.on]);
    }
  }
  return { id, version: done.rows[0].version };
}

async function putInList(db, list, memberId, body) {
  const { table, key, fields, addOnly } = LISTS[list];
  const columns = columnsOf(fields, body);
  const names = columns.map(([c]) => c);
  const others = names.filter((c) => c !== key);
  await db.query(
    `insert into ${table} (member_id, ${names.join(', ')}) values ($1, ${names.map((_, i) => `$${i + 2}`).join(', ')})
     on conflict ${addOnly ? 'do nothing' : `(member_id, ${key}) do update set ${others.map((c) => `${c} = excluded.${c}`).join(', ')}`}`,
    [memberId, ...columns.map(([, v]) => v)]);
  return { ok: true };
}

async function removeFromList(db, list, memberId, key) {
  const { table, key: column, addOnly } = LISTS[list];
  if (addOnly) throw new Refused(404, 'not_found');
  const { rowCount } = await db.query(`delete from ${table} where member_id = $1 and ${column}::text = $2`, [memberId, key]);
  if (!rowCount) throw new Refused(404, 'not_found');
  return { ok: true };
}

/** Removed when a person no longer has a long-term condition. Their readings stay. */
async function removeFollowUp(db, id) {
  const { rowCount } = await db.query('delete from follow_ups where id = $1', [id]);
  if (!rowCount) throw new Refused(404, 'not_found');
  return { ok: true };
}

async function addGrievance(db, body) {
  if (!isRecord(body) || typeof body.id !== 'string' || typeof body.text !== 'string' || !body.text.trim() || body.text.length > 2000) throw new Refused(400, 'bad_request');
  columnsOf({ id: 1, householdId: 1, applicationId: 1, category: 1, text: 1 }, body);
  const { rowCount } = await db.query(
    `insert into grievances (id, household_id, ward_id, application_id, category, body) select $1, h.id, h.ward_id, $3, $4, $5 from households h where h.id = $2 on conflict (id) do nothing`,
    [body.id, body.householdId, body.applicationId ?? null, body.category, body.text.trim()]);
  if (rowCount) return { id: body.id, version: 1 };
  // Sent twice because the first answer was lost: the complaint is already here.
  const { rows } = await db.query('select version from grievances where id = $1 and household_id = $2', [body.id, body.householdId]);
  if (!rows[0]) throw new Refused(404, 'not_found');
  return { id: body.id, version: rows[0].version };
}

async function updateGrievance(db, id, body) {
  columnsOf({ version: 1, assignedTo: 1, resolution: 1 }, body);
  const text = (v) => typeof v === 'string' && v.trim();
  const closing = text(body.resolution);
  if (!closing && !text(body.assignedTo)) throw new Refused(400, 'bad_request');
  const { rows } = await db.query(
    closing
      ? `update grievances set status = 'Resolved', closed_on = current_date, resolution = $3 where id = $1 and version = $2 and status <> 'Resolved' returning version`
      : `update grievances set status = 'Assigned', assigned_to = $3 where id = $1 and version = $2 and status <> 'Resolved' returning version`,
    [id, body.version, closing || text(body.assignedTo)]);
  if (rows[0]) return { id, version: rows[0].version };
  const now = (await db.query('select * from grievances where id = $1', [id])).rows[0];
  throw now ? new Refused(409, 'changed_by_someone_else', { current: toRecord(GRIEVANCE, now) }) : new Refused(404, 'not_found');
}

/** A rule decides what a family is told, so one the rule engine could misread is never stored. */
function checkConditions(rule) {
  const groups = ['all', 'any', 'none'];
  const good = (c) => {
    const def = isRecord(c) && findField(c.scope, c.field);
    if (!def || !OPERATORS_BY_KIND[def.kind].includes(c.op) || typeof c.label !== 'string') return false;
    if (def.kind === 'number') return typeof c.value === 'number';
    if (def.kind === 'boolean') return typeof c.value === 'boolean';
    if (def.kind === 'text') return typeof c.value === 'string';
    return Array.isArray(c.value) && c.value.length > 0 && c.value.every((v) => def.options.some((o) => o.value === v));
  };
  if (!Array.isArray(rule.all) || rule.all.length === 0 || !groups.every((g) => rule[g] === undefined || (Array.isArray(rule[g]) && rule[g].every(good)))) throw new Refused(400, 'bad_rule');
}

/** Publishes a new version of a scheme's rule. The one before it ends the day before, and is kept. */
async function publishRule(db, body) {
  const { scheme, rule, basedOn = 0 } = isRecord(body) ? body : {};
  if (!isRecord(scheme) || !isRecord(rule) || typeof scheme.id !== 'string' || !/^[a-z0-9_]{2,60}$/.test(scheme.id)) throw new Refused(400, 'bad_request');
  checkConditions(rule);
  checkValue('valid_until', rule.effectiveFrom);
  const columns = columnsOf(SCHEME, scheme, ['id']).map(([c, v]) => [c, v ?? (['per_household', 'is_social_pension', 'no_application'].includes(c) ? false : null)]);
  const names = columns.map(([c]) => c);
  // Also holds the scheme until this is finished, so two admins cannot publish the same version.
  await db.query(
    `insert into schemes (panchayat_id, id, ${names.join(', ')}) values (my_panchayat(), $1, ${names.map((_, i) => `$${i + 2}`).join(', ')})
     on conflict (panchayat_id, id) do update set ${names.map((c) => `${c} = excluded.${c}`).join(', ')}`, [scheme.id, ...columns.map(([, v]) => v)]);
  const { rows } = await db.query('select coalesce(max(version), 0) as last from scheme_rules where scheme_id = $1', [scheme.id]);
  if (rows[0].last !== basedOn) throw new Refused(409, 'changed_by_someone_else');
  const from = (await db.query('select greatest(current_date, $1::date) as day', [rule.effectiveFrom ?? null])).rows[0].day;
  await db.query('update scheme_rules set effective_to = $2::date - 1 where scheme_id = $1 and (effective_to is null or effective_to >= $2::date)', [scheme.id, from]);
  await db.query('insert into scheme_rules values (my_panchayat(), $1, $2, $3, $4, $5, $6, $7, $8)',
    [scheme.id, basedOn + 1, rule.active !== false, from, null, JSON.stringify({ all: rule.all, any: rule.any, none: rule.none }), rule.docs, rule.urgency]);
  return { schemeId: scheme.id, version: basedOn + 1, effectiveFrom: from };
}

/** Everything the signed-in person may see, as the app keeps it. PostgreSQL leaves out the rest. */
async function everything(db, role) {
  const all = async (sql) => (await db.query(sql)).rows;
  const group = (rows, by, make) => {
    const out = new Map();
    for (const r of rows) out.set(r[by], [...(out.get(r[by]) ?? []), make(r)]);
    return out;
  };
  const listOf = async (list, order) => group(await all(`select * from ${LISTS[list].table} order by ${order}`), 'member_id', (r) => toRecord(LISTS[list].fields, r, []));
  const out = {
    schemes: (await all('select * from schemes order by category, name')).map((r) => toRecord(SCHEME, r, ['id'])),
    rules: (await all('select * from scheme_rules order by scheme_id, version')).map((r) => ({
      id: `rule_${r.scheme_id}_v${r.version}`, schemeId: r.scheme_id, version: r.version, active: r.active, effectiveFrom: r.effective_from, effectiveTo: r.effective_to ?? undefined,
      ...r.conditions, docs: r.documents, urgency: r.urgency,
    })),
  };
  if (role !== 'ADMIN') {
    const [doses, visits, readings] = [await listOf('doses', 'dose_id'), await listOf('visits', 'visit_no'), await listOf('readings', 'taken_on, id')];
    out.followUps = (await all('select * from follow_ups')).map((r) => ({ ...toRecord(FOLLOW_UP, r), readings: readings.get(r.member_id) ?? [] }));
    const care = (id) => ({ doses: doses.get(id) ?? [], ancVisits: visits.get(id) ?? [] });
    if (role === 'HI') {
      out.people = (await all('select * from care_people')).map((r) => ({
        ...toRecord({ householdId: 'household_id', name: 'name', dob: 'dob', gender: 'gender', isPregnant: 'is_pregnant', edd: 'due_date', chronicConditions: 'chronic_conditions', isBedridden: 'is_bedridden', carerName: 'carer_name', headName: 'head_name', phone: 'phone', ward: 'ward' }, r, ['id']),
        ...care(r.id),
      }));
    } else {
      const documents = await listOf('documents', 'type');
      const steps = group(await all('select * from application_steps'), 'application_id', (r) => ({ status: r.status, on: r.reached_on }));
      // A stage that was undone stays in the table, but is not part of the history until it is reached again.
      const history = (a) => (steps.get(a.id) ?? []).filter((s) => STAGES.indexOf(s.status) <= STAGES.indexOf(a.status)).sort((x, y) => STAGES.indexOf(x.status) - STAGES.indexOf(y.status));
      out.households = (await all('select h.*, w.name as ward, p.name as panchayat from households h join wards w on w.id = h.ward_id join panchayats p on p.id = h.panchayat_id order by h.head_name'))
        .map((r) => ({ ...toRecord(HOUSEHOLD, r), ward: r.ward, panchayat: r.panchayat, updatedAt: r.updated_at }));
      out.members = (await all('select * from members order by dob')).map((r) => ({ ...toRecord(MEMBER, r), ...care(r.id), documents: documents.get(r.id) ?? [] }));
      out.applications = (await all('select * from applications order by id')).map((r) => ({ ...toRecord(APPLICATION, r), history: history(r) }));
    }
  }
  if (role !== 'HI') {
    out.grievances = (await all('select g.*, w.name as ward from grievances g join wards w on w.id = g.ward_id order by g.created_on desc, g.id')).map((r) => ({ ...toRecord(GRIEVANCE, r), ward: r.ward }));
  }
  if (role === 'ADMIN' || role === 'HI') {
    out.wardTotals = (await all('select * from ward_totals order by ward')).map((r) => ({ ward: r.ward, families: r.families, people: r.people, openApplications: r.open_applications, openGrievances: r.open_grievances }));
  }
  return out;
}

module.exports = { Refused, VERSIONED, LISTS, isRecord, save, putInList, removeFromList, removeFollowUp, addGrievance, updateGrievance, publishRule, everything };
