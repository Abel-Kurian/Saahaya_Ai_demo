/** Talks to the real server over HTTP, the way a phone or an attacker would. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { createServer } = require('../server.cjs');
const { startTemporary, DEMO_PASSWORD } = require('./temporary.cjs');

let temporary, server, owner, base;
const tokens = {};

async function call(who, method, path, body, headers = {}) {
  const token = tokens[who] ?? who;
  const res = await fetch(base + path, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
const signIn = (username, password) => call(null, 'POST', '/sign-in', { username, password });
const is = (r, status, error) => assert.deepEqual([r.status, r.body.error], [status, error], JSON.stringify(r.body));

/** Each server counts sign-in tries by address, so tests that make many get a fresh one. */
async function restart() {
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  server = createServer(temporary.server);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  temporary = await startTemporary(Number(process.env.TEST_PG_PORT ?? 54329) + 1);
  owner = new Client({ ...temporary.admin, database: 'sahaaya' });
  await owner.connect();
  await restart();
  await Promise.all(['sunitha', 'biju', 'admin', 'rajan'].map(async (name) => {
    const r = await signIn(name, DEMO_PASSWORD);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    tokens[name] = r.body.token;
  }));
});
after(async () => {
  await owner?.end();
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  temporary?.stop();
});

const records = async (who) => (await call(who, 'GET', '/records')).body;
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const MADE_BY_SERVER = ['id', 'ward', 'panchayat', 'updatedAt'];
const LISTS = ['doses', 'ancVisits', 'documents'];

test('signing in says who you are, and never returns a hash', async () => {
  const me = (await call('sunitha', 'GET', '/me')).body;
  assert.deepEqual(me, { id: 'acc_sunitha', username: 'sunitha', name: 'Sunitha M.', role: 'ASHA', ward: 'Ward 4', panchayat: 'Mulanthuruthy', mustChange: false });
  is(await signIn('sunitha', 'not-the-password'), 401, 'wrong');
  is(await signIn('no.such.person', 'not-the-password'), 401, 'wrong');
});

test('no token, a made-up token and a signed-out token get nothing', async () => {
  for (const t of [null, 'x', 'A'.repeat(43), "' or 1=1 --"]) is(await call(t, 'GET', '/records'), 401, 'signed_out');
  const { token } = (await signIn('rajan', DEMO_PASSWORD)).body;
  assert.equal((await call(token, 'GET', '/records')).status, 200);
  assert.equal((await call(token, 'POST', '/sign-out', {})).status, 200);
  is(await call(token, 'GET', '/records'), 401, 'signed_out');
  const kept = await owner.query('select token_hash from sessions');
  assert.ok(kept.rows.every((r) => r.token_hash !== tokens.sunitha && r.token_hash.length === 64));
});

test('each role is sent only what it may see', async () => {
  const s = await records('sunitha');
  assert.equal(s.households.length, 5);
  assert.ok(s.households.every((h) => h.ward === 'Ward 4'));
  const lakshmi = s.members.find((m) => m.id === 'mem_001');
  assert.equal(lakshmi.monthlyIncome, 1500);
  assert.equal(lakshmi.dob, '1958-05-14');
  assert.ok(lakshmi.documents.length > 0);
  assert.equal(s.schemes.length, 29);

  const r = await records('rajan');
  assert.deepEqual(r.households.map((h) => h.id), ['hh_002']);
  assert.ok(r.members.every((m) => m.householdId === 'hh_002'));

  const b = await records('biju');
  assert.deepEqual([b.households, b.members, b.applications, b.grievances], [undefined, undefined, undefined, undefined]);
  assert.doesNotMatch(JSON.stringify(b.people), /caste|income|disability|ration/i);

  const a = await records('admin');
  assert.deepEqual([a.households, a.members, a.people, a.applications], [undefined, undefined, undefined, undefined]);
  assert.equal(a.wardTotals.find((w) => w.ward === 'Ward 4').families, 5);
  assert.doesNotMatch(JSON.stringify(a), /Lakshmi|Rajan|9000000/);
});

test('what the server sends gives the same scheme results as the app', async () => {
  const { evaluateMemberAllSchemes } = require('../../.build/engine/eligibilityEngine.js');
  const { buildSeed } = require('../../.build/data/seedData.js');
  const { SCHEMES_CATALOG, DEFAULT_RULES } = require('../../.build/data/schemesCatalog.js');
  const today = new Date().toISOString().slice(0, 10);
  const s = await records('sunitha');
  const seed = buildSeed();
  const results = (from, schemes, rules, id) => {
    const m = from.members.find((x) => x.id === id);
    const h = from.households.find((x) => x.id === m.householdId);
    const family = from.members.filter((x) => x.householdId === h.id);
    return Object.fromEntries(evaluateMemberAllSchemes(m, h, schemes, rules, { today, householdMembers: family, unranked: true }).map((r) => [r.scheme.id, [r.outcome, r.missingFields, r.docsHeld.length]]).sort());
  };
  for (const m of s.members) assert.deepEqual(results(s, s.schemes, s.rules, m.id), results(seed, SCHEMES_CATALOG, DEFAULT_RULES, m.id), m.name);
});

test('a field officer registers a family and records care', async () => {
  const s = await records('sunitha');
  const home = without(s.households[0], 'version', ...MADE_BY_SERVER);
  assert.deepEqual((await call('sunitha', 'PUT', '/households/hh_new', { ...home, headName: 'Test Devi' })).body, { id: 'hh_new', version: 1 });
  const person = without(s.members[0], 'id', 'version', ...LISTS);
  assert.equal((await call('sunitha', 'PUT', '/members/mem_new', { ...person, householdId: 'hh_new', name: 'Test Devi' })).status, 200);
  for (const body of [{ doseId: 'bcg', givenOn: '2026-01-01' }, { doseId: 'bcg', givenOn: '2026-01-02' }]) assert.equal((await call('sunitha', 'PUT', '/members/mem_new/doses', body)).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await call('sunitha', 'PUT', '/members/mem_new/readings', { id: 'r1', on: '2026-01-01', systolic: 130, diastolic: 85 })).status, 200);
  assert.equal((await call('sunitha', 'PUT', '/follow-ups/chr_new', { memberId: 'mem_new', nextVisit: '2027-01-30', refillDue: '2027-01-30' })).status, 200);
  assert.equal((await call('sunitha', 'PUT', '/members/mem_new/documents', { type: 'Income certificate', certificateNo: 'IC-1', source: 'seen', addedOn: '2026-01-01' })).status, 200);
  assert.equal((await call('sunitha', 'PUT', '/applications/app_new', { householdId: 'hh_new', memberId: 'mem_new', schemeId: 'ignoaps', status: 'applied', history: [{ status: 'applied', on: '2026-01-01' }] })).status, 200);
  const now = await records('sunitha');
  const m = now.members.find((x) => x.id === 'mem_new');
  assert.deepEqual(m.doses, [{ doseId: 'bcg', givenOn: '2026-01-02' }]);
  assert.equal(m.documents[0].certificateNo, 'IC-1');
  assert.equal(now.households.find((h) => h.id === 'hh_new').ward, 'Ward 4');
  assert.equal(now.followUps.find((f) => f.id === 'chr_new').readings.length, 1);
  assert.deepEqual(now.applications.find((a) => a.id === 'app_new').history, [{ status: 'applied', on: '2026-01-01' }]);
  assert.equal((await call('sunitha', 'DELETE', '/members/mem_new/doses/bcg')).status, 200);
  is(await call('sunitha', 'DELETE', '/members/mem_new/doses/bcg'), 404, 'not_found');
});

test('two people changing the same family: the second is told, and nothing is lost', async () => {
  const h = (await records('sunitha')).households.find((x) => x.id === 'hh_004');
  const body = without(h, ...MADE_BY_SERVER);
  const both = await Promise.all([call('sunitha', 'PUT', '/households/hh_004', { ...body, landCents: 10 }), call('sunitha', 'PUT', '/households/hh_004', { ...body, landCents: 20 })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const refused = both.find((r) => r.status === 409);
  assert.equal(refused.body.error, 'changed_by_someone_else');
  assert.ok([10, 20].includes(refused.body.current.landCents));
  assert.equal(refused.body.current.version, h.version + 1);
});

test('a fact that is no longer known is cleared, not kept from before', async () => {
  const m = (await records('sunitha')).members.find((x) => x.id === 'mem_011');
  const body = without(m, 'id', ...LISTS, 'isTaxPayer');
  assert.equal((await call('sunitha', 'PUT', '/members/mem_011', body)).status, 200);
  assert.equal((await records('sunitha')).members.find((x) => x.id === 'mem_011').isTaxPayer, undefined);
});

test('nobody reaches another family, ward or job by changing the address', async () => {
  const dose = { doseId: 'x', givenOn: '2026-01-01' };
  is(await call('sunitha', 'PUT', '/members/mem_006/doses', dose), 403, 'not_allowed');
  is(await call('rajan', 'PUT', '/members/mem_004/doses', dose), 403, 'not_allowed');
  assert.equal((await call('biju', 'PUT', '/members/mem_006/doses', dose)).status, 200);
  const s = await records('sunitha');
  const m = without(s.members.find((x) => x.id === 'mem_001'), 'id', ...LISTS);
  is(await call('rajan', 'PUT', '/members/mem_001', m), 404, 'not_found');
  is(await call('sunitha', 'PUT', '/members/mem_006', m), 404, 'not_found');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, householdId: 'hh_003' }), 403, 'not_allowed');
  // A new record using someone else's id says only that it is taken.
  const taken = await call('sunitha', 'PUT', '/members/mem_006', without(m, 'version'));
  assert.deepEqual([taken.status, taken.body], [409, { error: 'changed_by_someone_else' }]);
  for (const who of ['sunitha', 'biju', 'rajan']) {
    assert.deepEqual((await call(who, 'GET', '/audit')).body, [], who);
    is(await call(who, 'POST', '/accounts', { username: 'sneaky', name: 'S', role: 'ADMIN' }), 403, 'not_allowed');
    is(await call(who, 'POST', '/accounts/acc_admin/reset', {}), 403, 'not_allowed');
    is(await call(who, 'PATCH', '/accounts/acc_admin', { disabled: true }), 404, 'not_found');
  }
});

test('bad requests are refused without saying anything private', async () => {
  const m = without((await records('sunitha')).members.find((x) => x.id === 'mem_001'), 'id', ...LISTS);
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, aadhaarLast4: '1234' }), 400, 'unknown_fields');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, disabilityPct: 500 }), 400, 'bad_value');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, dob: 'yesterday' }), 400, 'bad_value');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, dob: '2090-01-01' }), 400, 'bad_value');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, name: { a: 1 } }), 400, 'bad_value');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, monthlyIncome: 'NaN' }), 400, 'bad_value');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, gender: null }), 400, 'missing_value');
  is(await call('sunitha', 'PUT', "/members/x'%20or%201=1", m), 404, 'not_found');
  is(await call('sunitha', 'PUT', '/members/mem_001', '{bad'), 400, 'bad_request');
  is(await call('sunitha', 'PUT', '/members/mem_001', '[1]'), 400, 'bad_request');
  is(await call('sunitha', 'PUT', '/members/mem_001', m, { 'content-type': 'text/plain' }), 415, 'json_only');
  is(await call('sunitha', 'PUT', '/members/mem_001', { ...m, name: 'x'.repeat(300_000) }), 413, 'too_big');
  is(await call('sunitha', 'DELETE', '/members/mem_001/doses/%E0%A4%A'), 400, 'bad_request');
  is(await call('sunitha', 'GET', '/nothing'), 404, 'not_found');
});

test('a complaint goes from the citizen to the admin and back', async () => {
  const complaint = { id: 'grv_new', householdId: 'hh_002', category: 'Delay', text: 'No reply for two months' };
  for (let i = 0; i < 2; i++) assert.deepEqual((await call('rajan', 'POST', '/grievances', complaint)).body, { id: 'grv_new', version: 1 });
  is(await call('rajan', 'POST', '/grievances', { ...complaint, id: 'grv_x', householdId: 'hh_001' }), 404, 'not_found');
  is(await call('rajan', 'PATCH', '/grievances/grv_new', { version: 1, resolution: 'done' }), 409, 'changed_by_someone_else');
  assert.equal((await call('admin', 'PATCH', '/grievances/grv_new', { version: 1, assignedTo: 'Sunitha' })).body.version, 2);
  is(await call('admin', 'PATCH', '/grievances/grv_new', { version: 1, resolution: 'Paid' }), 409, 'changed_by_someone_else');
  assert.equal((await call('admin', 'PATCH', '/grievances/grv_new', { version: 2, resolution: 'Paid today' })).status, 200);
  const mine = (await records('rajan')).grievances.find((g) => g.id === 'grv_new');
  assert.deepEqual([mine.status, mine.resolution], ['Resolved', 'Paid today']);
});

test('publishing a rule keeps the old one, and a rule the app could misread is refused', async () => {
  const a = await records('admin');
  const scheme = a.schemes.find((s) => s.id === 'ignoaps');
  const old = a.rules.find((r) => r.schemeId === 'ignoaps');
  const rule = { all: [{ scope: 'member', field: 'age', op: '>=', value: 65, label: 'Age: at least 65' }], docs: old.docs, urgency: 3, active: true };
  for (const change of [{ value: '65' }, { field: 'shoeSize' }, { op: 'in' }]) is(await call('admin', 'POST', '/rules', { scheme, rule: { ...rule, all: [{ ...rule.all[0], ...change }] }, basedOn: old.version }), 400, 'bad_rule');
  is(await call('admin', 'POST', '/rules', { scheme, rule: { ...rule, all: [] }, basedOn: old.version }), 400, 'bad_rule');
  is(await call('sunitha', 'POST', '/rules', { scheme, rule, basedOn: old.version }), 403, 'not_allowed');
  assert.equal((await call('admin', 'POST', '/rules', { scheme, rule, basedOn: old.version })).body.version, old.version + 1);
  is(await call('admin', 'POST', '/rules', { scheme, rule, basedOn: old.version }), 409, 'changed_by_someone_else');
  const now = (await records('sunitha')).rules.filter((r) => r.schemeId === 'ignoaps');
  assert.equal(now.length, 2);
  assert.ok(now[0].effectiveTo < now[1].effectiveFrom);
  assert.equal(now[1].effectiveTo, undefined);
});

test('a new officer must replace the temporary password, and can be switched off at once', async () => {
  const made = (await call('admin', 'POST', '/accounts', { username: 'New.Officer', name: 'New Officer', role: 'ASHA', ward: 'Ward 5' })).body;
  is(await call('admin', 'POST', '/accounts', { username: 'new.officer', name: 'Again', role: 'HI' }), 409, 'already_exists');
  const first = (await signIn('new.officer', made.password)).body;
  assert.equal(first.account.mustChange, true);
  is(await call(first.token, 'GET', '/records'), 403, 'choose_new_password');
  const change = (body) => call(first.token, 'POST', '/password', body);
  is(await change({ current: 'wrong-one-9', next: 'purple-boat-77' }), 401, 'wrong');
  is(await change({ current: made.password, next: 'password123' }), 400, 'password_common');
  const elsewhere = (await signIn('new.officer', made.password)).body.token;
  assert.equal((await change({ current: made.password, next: 'purple-boat-77' })).status, 200);
  is(await call(elsewhere, 'GET', '/me'), 401, 'signed_out');
  assert.deepEqual((await records(first.token)).households.map((h) => h.ward), ['Ward 5', 'Ward 5', 'Ward 5']);

  assert.equal((await call('admin', 'PATCH', `/accounts/${made.id}`, { disabled: true })).status, 200);
  is(await call(first.token, 'GET', '/records'), 401, 'signed_out');
  is(await signIn('new.officer', 'purple-boat-77'), 401, 'disabled');
  is(await signIn('new.officer', 'some-other-1'), 401, 'wrong');
  is(await call('admin', 'PATCH', '/accounts/acc_admin', { disabled: true }), 404, 'not_found');
});

test('a citizen signs up with the card code and phone number, and guessing is locked', async () => {
  await restart();
  const up = (extra) => call(null, 'POST', '/sign-up', { familyCode: 'hh_001', phone: '9000000001', name: 'Lakshmi', username: 'lakshmi.a', password: 'purple-boat-77', ...extra });
  is(await up({ username: 'sunitha' }), 409, 'username_taken');
  const r = await up();
  assert.deepEqual([r.body.account.role, r.body.account.householdId], ['CITIZEN', 'hh_001']);
  assert.deepEqual((await records(r.body.token)).households.map((h) => h.id), ['hh_001']);
  for (let i = 0; i < 4; i++) is(await up({ familyCode: 'hh_005', phone: '9000000099', username: 'guess' }), 401, 'no_match');
  is(await up({ familyCode: 'hh_005', phone: '9000000099', username: 'guess' }), 429, 'locked');
  is(await up({ familyCode: 'hh_005', phone: '9000000005', username: 'guess' }), 429, 'locked');
});

test('many wrong passwords at once still lock the account, even against the right one', async () => {
  await restart();
  const all = await Promise.all(Array.from({ length: 12 }, () => signIn('biju', 'wrong-guess-1')));
  assert.equal(all.filter((r) => r.body.error === 'wrong').length, 4);
  assert.equal(all.filter((r) => r.body.error === 'locked').length, 8);
  const r = await signIn('biju', DEMO_PASSWORD);
  is(r, 429, 'locked');
  assert.ok(r.body.waitSeconds > 0 && r.body.waitSeconds <= 30);
  assert.equal((await call('biju', 'GET', '/me')).status, 200);
});

test('one address cannot flood the sign-in page', async () => {
  await restart();
  const all = await Promise.all(Array.from({ length: 34 }, (_, i) => call(null, 'POST', '/sign-in', { username: `nobody${i}` })));
  assert.equal(all.filter((r) => r.status === 429).length, 4);
});

test('the activity log names who did it and holds no passwords', async () => {
  const log = (await call('admin', 'GET', '/audit')).body;
  assert.ok(log.some((l) => l.action === 'INSERT' && l.table === 'households' && l.record === 'hh_new' && l.by === 'Sunitha M.'));
  assert.ok(log.some((l) => l.action === 'PASSWORD'));
  assert.doesNotMatch(JSON.stringify(log), /purple-boat|Test Devi/);
});
