/** Asks PostgreSQL directly, as the server would, for records that each role should not reach. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { createDatabase } = require('../create.cjs');
const { startTemporary } = require('./temporary.cjs');

let temporary, server, owner;

before(async () => {
  temporary = await startTemporary(Number(process.env.TEST_PG_PORT ?? 54329));
  server = new Client(temporary.server);
  owner = new Client({ ...temporary.admin, database: 'sahaaya' });
  await server.connect();
  await owner.connect();
  // A second panchayat, to prove the two stay apart.
  await owner.query(`
    insert into panchayats values ('other', 'Other');
    insert into wards values ('other-1', 'other', 'Ward 4');
    insert into households (id, panchayat_id, ward_id, head_name, area_type, ration_card, income_band, house_type, data_consent, consent_date)
      values ('hh_other', 'other', 'other-1', 'Other Head', 'rural', 'PHH', 'LOW', 'pucca', true, '2026-01-01');
    insert into members (id, household_id, name, dob, gender, marital_status, relation, caste, occupation)
      values ('mem_other', 'hh_other', 'Other Person', '1980-01-01', 'female', 'married', 'Head', 'OBC', 'homemaker');
    insert into accounts (id, panchayat_id, username, name, role, ward_id, must_change) values ('acc_other', 'other', 'other', 'Other Officer', 'ASHA', 'other-1', false);
    insert into grievances (id, household_id, ward_id, category, body) values ('grv_other', 'hh_other', 'other-1', 'Delay', 'Late');
    -- Here each person's sign-in fingerprint is simply their account id.
    insert into sessions (token_hash, account_id, expires_at) select id, id, now() + interval '1 day' from accounts;`);
});

after(async () => {
  await server?.end();
  await owner?.end();
  temporary?.stop();
});

/** Runs one request as a signed-in person, then undoes it so tests cannot affect each other. */
async function as(account, sql, params) {
  await server.query('begin');
  try {
    if (account) await server.query("select set_config('app.session', $1, true)", [account]);
    return await server.query(sql, params);
  } finally {
    await server.query('rollback');
  }
}
const ids = async (account, sql) => (await as(account, sql)).rows.map((r) => r.id).sort();
const denied = (account, sql) => assert.rejects(as(account, sql), { code: '42501' }, sql);
const PRIVATE = ['households', 'members', 'member_documents', 'vaccine_doses', 'pregnancy_visits', 'follow_ups', 'readings', 'applications', 'application_steps'];
const count = async (account, table) => Number((await as(account, `select count(*) from ${table}`)).rows[0].count);

test('all the invented families are stored, and no Aadhaar digits', async () => {
  const total = async (t) => Number((await owner.query(`select count(*) from ${t}`)).rows[0].count);
  assert.equal(await total('households'), 9);
  assert.equal(await total('schemes'), 29);
  assert.equal(await total('scheme_rules'), 29);
  for (const t of PRIVATE) assert.ok((await total(t)) > 0, t);
  const columns = await owner.query("select column_name from information_schema.columns where table_schema = 'public' and column_name ~* 'aadhaar|photo|image'");
  assert.deepEqual(columns.rows, []);
});

test('nobody signed in, an unknown, switched-off, expired or temporary-password sign-in: all see nothing', async () => {
  await owner.query("insert into accounts (id, panchayat_id, username, name, role, ward_id, disabled, must_change) select x, panchayat_id, replace(x, 'acc_', '') || '.test', 'Off', 'ASHA', ward_id, x = 'acc_off', x = 'acc_new' from accounts, unnest(array['acc_off', 'acc_new', 'acc_old']) x where id = 'acc_sunitha'");
  await owner.query("insert into sessions values ('acc_off', 'acc_off', now(), now() + interval '1 day'), ('acc_new', 'acc_new', now(), now() + interval '1 day'), ('acc_old', 'acc_old', now(), now() - interval '1 second')");
  for (const who of [null, 'acc_nobody', 'acc_off', 'acc_old', 'acc_new']) {
    for (const t of [...PRIVATE, 'grievances', 'accounts', 'schemes', 'audit_log', 'care_people', 'ward_totals']) assert.equal(await count(who, t), 0, `${who} ${t}`);
  }
});

test('a field officer sees only their own ward', async () => {
  const seen = await as('acc_sunitha', 'select distinct w.name from households h join wards w on w.id = h.ward_id');
  assert.deepEqual(seen.rows, [{ name: 'Ward 4' }]);
  const theirs = await ids('acc_sunitha', 'select id from households');
  assert.equal(theirs.length, 5);
  assert.ok(!theirs.includes('hh_003'));
  for (const t of PRIVATE.slice(2, 7)) {
    const right = await owner.query(`select count(*) from ${t} x join members m on m.id = x.member_id join households h on h.id = m.household_id join wards w on w.id = h.ward_id where w.id = 'mulanthuruthy-ward-4'`);
    assert.equal(await count('acc_sunitha', t), Number(right.rows[0].count), t);
  }
  assert.deepEqual(await ids('acc_other', 'select id from households'), ['hh_other']);
  assert.deepEqual(await ids('acc_other', 'select id from members'), ['mem_other']);
});

test('a field officer cannot change, add to or move families outside their ward', async () => {
  assert.equal((await as('acc_sunitha', "update members set name = 'x' where id = 'mem_006'")).rowCount, 0);
  assert.equal((await as('acc_sunitha', "update members set name = 'x' where id = 'mem_001'")).rowCount, 1);
  await denied('acc_sunitha', "update members set household_id = 'hh_003' where id = 'mem_001'");
  await denied('acc_sunitha', "update households set ward_id = 'mulanthuruthy-ward-5' where id = 'hh_001'");
  await denied('acc_sunitha', "insert into vaccine_doses values ('mem_006', 'bcg', '2026-01-01')");
});

test('a citizen reads only their own family and cannot change it', async () => {
  assert.deepEqual(await ids('acc_rajan', 'select id from households'), ['hh_002']);
  assert.deepEqual(await ids('acc_rajan', 'select id from members'), ['mem_003', 'mem_004', 'mem_005', 'mem_008']);
  assert.equal((await as('acc_rajan', "update members set monthly_income = 0 where id = 'mem_003'")).rowCount, 0);
  assert.equal((await as('acc_rajan', "update applications set status = 'paid'")).rowCount, 0);
  await denied('acc_rajan', "insert into vaccine_doses values ('mem_004', 'x', '2026-01-01')");
  const complain = (family, ward) => `insert into grievances (id, household_id, ward_id, category, body) values ('g1', '${family}', 'mulanthuruthy-ward-${ward}', 'Delay', 'Late')`;
  assert.equal((await as('acc_rajan', complain('hh_002', 4))).rowCount, 1);
  await denied('acc_rajan', complain('hh_001', 4));
});

test('the Health Inspector records care, but never sees caste, income or disability', async () => {
  for (const t of ['households', 'members', 'member_documents', 'applications']) assert.equal(await count('acc_biju', t), 0, t);
  const people = await as('acc_biju', 'select * from care_people');
  assert.ok(people.rows.length > 10);
  assert.ok(!people.rows.some((p) => p.id === 'mem_other'));
  for (const f of people.fields) assert.doesNotMatch(f.name, /caste|income|disab|ration|pension/);
  assert.equal((await as('acc_biju', "insert into vaccine_doses values ('mem_006', 'x', '2026-01-01')")).rowCount, 1);
  await denied('acc_biju', "insert into vaccine_doses values ('mem_other', 'x', '2026-01-01')");
  assert.equal(await count('acc_sunitha', 'care_people'), 0);
});

test('the admin sees totals and complaints, and no family records', async () => {
  for (const t of [...PRIVATE, 'care_people']) assert.equal(await count('acc_admin', t), 0, t);
  const totals = await as('acc_admin', 'select * from ward_totals order by ward');
  assert.deepEqual(totals.rows.map((r) => [r.ward, Number(r.families)]), [['Ward 4', 5], ['Ward 5', 3]]);
  assert.ok((await count('acc_admin', 'grievances')) > 0);
  assert.ok(!(await ids('acc_admin', 'select id from grievances')).includes('grv_other'));
  for (const who of ['acc_sunitha', 'acc_rajan']) assert.equal(await count(who, 'ward_totals'), 0, who);
});

test('only the admin changes schemes, and only in their own panchayat', async () => {
  const hold = "update schemes set availability = 'on_hold' where id = 'ignoaps'";
  assert.equal((await as('acc_admin', hold)).rowCount, 1);
  for (const who of ['acc_sunitha', 'acc_biju', 'acc_rajan', 'acc_other']) assert.equal((await as(who, hold)).rowCount, 0, who);
  await denied('acc_admin', "update scheme_rules set conditions = '{}' where scheme_id = 'ignoaps'");
});

test('accounts: staff by the admin, families by their field officer, and nobody raises their own role', async () => {
  const add = (name, role, extra) => `insert into accounts (id, panchayat_id, username, name, role, ${extra[0]}) values ('a1', 'mulanthuruthy', '${name}', 'New', '${role}', '${extra[1]}')`;
  assert.equal((await as('acc_admin', add('new.officer', 'ASHA', ['ward_id', 'mulanthuruthy-ward-5']))).rowCount, 1);
  await denied('acc_admin', add('new.family', 'CITIZEN', ['household_id', 'hh_001']));
  assert.equal((await as('acc_sunitha', add('new.family', 'CITIZEN', ['household_id', 'hh_001']))).rowCount, 1);
  await denied('acc_sunitha', add('new.family', 'CITIZEN', ['household_id', 'hh_003']));
  await denied('acc_sunitha', add('new.officer', 'ASHA', ['ward_id', 'mulanthuruthy-ward-5']));
  for (const who of ['acc_admin', 'acc_sunitha', 'acc_rajan']) await denied(who, `update accounts set role = 'ADMIN' where id = '${who}'`);
  assert.deepEqual(await ids('acc_rajan', 'select id from accounts'), ['acc_rajan']);
});

test('the server login cannot read passwords, delete families, touch the log or switch the rules off', async () => {
  for (const who of ['acc_admin', 'acc_sunitha']) {
    for (const t of ['credentials', 'sessions', 'failed_tries']) await denied(who, `select * from ${t}`);
    await denied(who, `select open_session('acc_admin', 'x')`);
    await denied(who, `update accounts set must_change = false`);
    for (const t of ['households', 'members', 'applications', 'grievances', 'accounts', 'scheme_rules']) await denied(who, `delete from ${t}`);
    await denied(who, 'delete from audit_log');
    await denied(who, "update audit_log set account_id = 'someone'");
    await denied(who, "insert into audit_log (action, table_name, row_id) values ('INSERT', 'x', 'x')");
    await denied(who, 'alter table members disable row level security');
    await denied(who, 'set role sahaaya_owner');
  }
});

test('every change is logged with who made it, without the private values', async () => {
  await server.query('begin');
  await server.query("select set_config('app.session', 'acc_sunitha', true)");
  await server.query("update members set monthly_income = 1234, caste = 'ST' where id = 'mem_001'");
  await server.query("insert into vaccine_doses values ('mem_004', 'test-dose', '2026-01-01')");
  await server.query("delete from vaccine_doses where dose_id = 'test-dose'");
  const { rows } = await server.query("select version from members where id = 'mem_001'");
  assert.equal(rows[0].version, 2);
  await server.query("select set_config('app.session', 'acc_admin', true)");
  const log = await server.query("select action, table_name, row_id, columns, panchayat_id from audit_log where account_id = 'acc_sunitha' order by id");
  await server.query('rollback');
  assert.deepEqual(log.rows.map((r) => [r.action, r.table_name, r.row_id]), [['UPDATE', 'members', 'mem_001'], ['INSERT', 'vaccine_doses', 'mem_004/test-dose'], ['DELETE', 'vaccine_doses', 'mem_004/test-dose']]);
  assert.deepEqual(log.rows[0].columns.sort(), ['caste', 'monthly_income']);
  assert.ok(log.rows.every((r) => r.panchayat_id === 'mulanthuruthy'));
});

test('impossible records are refused', async () => {
  const bad = (code, sql) => assert.rejects(as('acc_sunitha', sql), { code }, sql);
  await bad('23514', "update members set disability_pct = 101 where id = 'mem_001'");
  await bad('23514', "update households set phone = '123' where id = 'hh_001'");
  await bad('23514', "update households set data_consent = false where id = 'hh_001'");
  await bad('23503', "insert into applications (id, panchayat_id, household_id, member_id, scheme_id, status) values ('a9', 'mulanthuruthy', 'hh_001', 'mem_003', 'ignoaps', 'applied')");
});

test('every table is protected, and setup will not run twice', async () => {
  const open = await owner.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open.rows, []);
  await assert.rejects(createDatabase(temporary.admin, 'sahaaya', 'mango-river-42'), /already set up/);
});
