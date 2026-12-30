/** Runs the app's own syncing code against the real server, with several pretend phones. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server.cjs');
const { startTemporary, DEMO_PASSWORD } = require('./temporary.cjs');
const { changes, newServerState, settle, sync, unsent } = require('../../.build/sync/sync.js');
const { createEmptyData } = require('../../.build/store/appData.js');
const A = require('../../.build/store/actions.js');
const { allCareEvents } = require('../../.build/engine/careSchedule.js');

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
let temporary, server, base;

async function request(token, method, path, body) {
  const res = await fetch(base + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

/** A phone with its own storage. `signal` is switched off to work without internet. */
async function phone(username) {
  const { token, account } = (await request(null, 'POST', '/sign-in', { username, password: DEMO_PASSWORD })).body;
  const p = {
    signal: true, token, sends: 0,
    data: { ...createEmptyData(), session: { accountId: account.id, role: account.role, name: account.name, ward: account.ward, householdId: account.householdId }, server: newServerState(account) },
    send: async (...args) => { if (!p.signal) return { status: 0, body: {} }; p.sends++; return request(p.token, ...args); },
    sync: () => sync(() => p.data, (f) => { p.data = f(p.data); }, p.send, () => today),
    act: (name, ...args) => { const next = A[name](p.data, today, ...args); assert.notEqual(next, p.data, `${name} did nothing`); p.data = next; },
    member: (id) => p.data.members.find((m) => m.id === id),
    home: (id) => p.data.households.find((h) => h.id === id),
  };
  assert.equal(await p.sync(), 'done');
  assert.deepEqual(changes(p.data), [], `${username} has nothing to send after the first fetch`);
  return p;
}
const settled = (p) => assert.deepEqual([changes(p.data), p.data.server.clashes, p.data.server.problems], [[], {}, {}]);

before(async () => {
  temporary = await startTemporary(Number(process.env.TEST_PG_PORT ?? 54329) + 2);
  server = createServer(temporary.server);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  temporary?.stop();
});

test('each role gets its own records, and fetching again changes nothing', async () => {
  const [s, b, a, r] = await Promise.all(['sunitha', 'biju', 'admin', 'rajan'].map(phone));
  assert.deepEqual([s.data.households.length, s.data.schemes.length], [5, 29]);
  assert.equal(b.data.households.length, 8);
  assert.ok(allCareEvents(b.data, today).length > 0);
  assert.equal(b.member('mem_001').casteCategory, undefined);
  assert.equal(a.data.households.length, 0);
  assert.equal(a.data.server.wardTotals.length, 2);
  assert.deepEqual(r.data.households.map((h) => h.id), ['hh_002']);
  for (const p of [s, b, a, r]) {
    const before = p.data;
    await p.sync();
    for (const list of ['households', 'members', 'applications', 'chronicFollowUps', 'grievances', 'schemes', 'rules']) assert.equal(p.data[list], before[list], `${list} was rewritten`);
  }
});

test('a day without internet is all sent when the signal is back', async () => {
  const p = await phone('sunitha');
  p.signal = false;
  const { id: _i, ...home } = p.home('hh_001');
  const { id: _m, ...person } = p.member('mem_001');
  p.act('saveHousehold', { ...home, id: 'hh_off', headName: 'Offline Family' }, { ...person, id: 'mem_off', householdId: 'hh_off', name: 'Offline Amma', chronicConditions: ['BP'], documents: [], doses: [], ancVisits: [], schemesReceived: [] });
  p.act('recordReading', 'mem_off', { systolic: 150, diastolic: 95 });
  p.act('setDocument', 'mem_off', 'Income certificate', 'held');
  p.act('recordBirth', 'mem_off', { name: 'Offline Baby', dob: today, gender: 'female' });
  const baby = p.data.members.find((m) => m.name === 'Offline Baby');
  p.act('completeCare', allCareEvents(p.data, today).find((e) => e.memberId === baby.id && e.kind === 'vaccine'));
  p.act('startApplication', p.member('mem_off'), p.data.schemes.find((s) => s.availability === 'open' && !s.noApplication));
  const app = p.data.applications.find((a) => a.memberId === 'mem_off');
  p.act('moveApplication', app.id, 1);
  p.act('addGrievance', { householdId: 'hh_off', category: 'Delay', text: 'Nobody came' });
  assert.equal(await p.sync(), 'offline');
  const waiting = changes(p.data).length;
  assert.ok(waiting >= 9, String(waiting));
  // The app is closed and opened again: only what was saved on the phone is left.
  p.data = JSON.parse(JSON.stringify(p.data));
  assert.equal(changes(p.data).length, waiting);
  p.signal = true;
  assert.equal(await p.sync(), 'done');
  settled(p);

  const other = await phone('sunitha');
  assert.equal(other.home('hh_off').headName, 'Offline Family');
  assert.equal(other.data.members.find((m) => m.name === 'Offline Baby').doses.length, 1);
  assert.equal(other.data.chronicFollowUps.find((f) => f.memberId === 'mem_off').readings.length, 1);
  assert.deepEqual(other.data.applications.find((a) => a.id === app.id).history.map((h) => h.status), ['recommended', 'applied']);
  assert.ok(other.data.grievances.some((g) => g.text === 'Nobody came'));
});

test('a stage moved back is moved back for everyone', async () => {
  const p = await phone('sunitha');
  const app = p.data.applications.find((a) => a.history.length > 1);
  p.act('moveApplication', app.id, -1);
  await p.sync();
  settled(p);
  const seen = (await phone('sunitha')).data.applications.find((a) => a.id === app.id);
  assert.deepEqual([seen.status, seen.history.length], [app.history.at(-2).status, app.history.length - 1]);
});

test('the connection drops after the server saved: sending again does not double anything', async () => {
  const p = await phone('sunitha');
  p.act('recordReading', 'mem_001', { systolic: 141 });
  p.act('addGrievance', { householdId: 'hh_001', category: 'Delay', text: 'Lost answer' });
  p.act('saveHousehold', { ...p.home('hh_001'), landCents: 7 });
  const real = p.send;
  p.send = async (method, ...rest) => { const r = await real(method, ...rest); return method === 'GET' ? r : { status: 0, body: {} }; };
  for (let i = 0; i < 6; i++) await p.sync();
  p.send = real;
  await p.sync();
  settled(p);
  const seen = await phone('sunitha');
  assert.equal(seen.data.grievances.filter((g) => g.text === 'Lost answer').length, 1);
  assert.equal(seen.data.chronicFollowUps.find((f) => f.memberId === 'mem_001').readings.filter((r) => r.systolic === 141).length, 1);
  assert.equal(seen.home('hh_001').landCents, 7);
});

test('two phones change different facts about one family: both are kept', async () => {
  const [a, b] = await Promise.all([phone('sunitha'), phone('sunitha')]);
  a.act('saveHousehold', { ...a.home('hh_005'), landCents: 33 });
  b.act('saveHousehold', { ...b.home('hh_005'), hasLpg: !b.home('hh_005').hasLpg });
  const lpg = b.home('hh_005').hasLpg;
  await a.sync();
  await b.sync();
  await a.sync();
  for (const p of [a, b]) { settled(p); assert.deepEqual([p.home('hh_005').landCents, p.home('hh_005').hasLpg], [33, lpg]); }
});

test('two phones change the same fact: the person is asked, and either answer works', async () => {
  for (const choice of ['mine', 'theirs']) {
    const [a, b] = await Promise.all([phone('sunitha'), phone('sunitha')]);
    const before = a.home('hh_005').landCents;
    a.act('saveHousehold', { ...a.home('hh_005'), landCents: before + 1 });
    b.act('saveHousehold', { ...b.home('hh_005'), landCents: before + 2 });
    await a.sync();
    await b.sync();
    assert.deepEqual(b.data.server.clashes['households/hh_005'].fields, ['landCents']);
    assert.equal(unsent(b.data), 1, 'signing out must not throw this away');
    assert.equal(b.home('hh_005').landCents, before + 2, 'their own answer stays on screen');
    await b.sync();
    assert.equal(b.data.server.clashes['households/hh_005'].theirs.body.landCents, before + 1, 'still asking');
    await a.sync();
    assert.equal(a.home('hh_005').landCents, before + 1, 'not sent before the person chose');
    b.data = settle(b.data, 'households/hh_005', choice, today);
    await b.sync();
    await a.sync();
    for (const p of [a, b]) { settled(p); assert.equal(p.home('hh_005').landCents, choice === 'mine' ? before + 2 : before + 1); }
  }
});

test('someone keeps working while the phone is sending', async () => {
  const p = await phone('sunitha');
  p.act('saveHousehold', { ...p.home('hh_004'), landCents: 51 });
  const real = p.send;
  p.send = async (method, ...rest) => {
    const r = await real(method, ...rest);
    if (method === 'PUT') { p.send = real; p.act('saveHousehold', { ...p.home('hh_004'), landCents: 52 }); }
    return r;
  };
  await p.sync();
  assert.equal(p.home('hh_004').landCents, 52);
  assert.equal(changes(p.data).length, 1);
  await p.sync();
  settled(p);
  assert.equal((await phone('sunitha')).home('hh_004').landCents, 52);
});

test('the inspector and the field officer record care for the same person', async () => {
  const [s, b] = await Promise.all([phone('sunitha'), phone('biju')]);
  const events = allCareEvents(b.data, today).filter((e) => e.kind === 'vaccine' && !e.doneOn && !e.waitingFor && s.member(e.memberId));
  b.act('completeCare', events[0]);
  const dose = events[0].id.split(':')[2];
  await b.sync();
  settled(b);
  await s.sync();
  assert.ok(s.member(events[0].memberId).doses.some((d) => d.doseId === dose));
  s.act('undoCare', events[0]);
  await s.sync();
  await b.sync();
  assert.ok(!b.member(events[0].memberId).doses.some((d) => d.doseId === dose));
});

test('a condition that is removed takes its follow-up with it, everywhere', async () => {
  const p = await phone('sunitha');
  const f = p.data.chronicFollowUps[0];
  p.act('saveMember', { ...p.member(f.memberId), chronicConditions: [] });
  await p.sync();
  settled(p);
  assert.ok(!(await phone('sunitha')).data.chronicFollowUps.some((x) => x.id === f.id));
});

test('a refused change stays on the phone with the reason, and the rest still goes', async () => {
  const p = await phone('sunitha');
  p.act('saveHousehold', { ...p.home('hh_004'), phone: '12345' });
  p.act('saveHousehold', { ...p.home('hh_001'), landCents: 9 });
  assert.equal(await p.sync(), 'done');
  assert.deepEqual(p.data.server.problems, { 'households/hh_004': 'bad_value' });
  assert.equal(p.home('hh_004').phone, '12345');
  assert.equal((await phone('sunitha')).home('hh_001').landCents, 9);
  p.act('saveHousehold', { ...p.home('hh_004'), phone: '9000000044' });
  await p.sync();
  settled(p);
});

test('an ended sign-in stops the sync and loses nothing', async () => {
  const p = await phone('sunitha');
  p.act('saveHousehold', { ...p.home('hh_001'), landCents: 11 });
  await request(p.token, 'POST', '/sign-out', {});
  assert.equal(await p.sync(), 'signed_out');
  assert.equal(p.home('hh_001').landCents, 11);
  assert.equal(changes(p.data).length, 1);
});
