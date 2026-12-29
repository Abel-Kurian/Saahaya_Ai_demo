const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const B = '../.build/';
const { AccountService, passwordProblem } = require(B + 'auth/accounts.js');
const { pbkdf2Sha256 } = require(B + 'auth/pbkdf2.js');
const { ChunkedStore } = require(B + 'storage/chunks.js');
const { cardCode, householdFromCode, qrMatrix } = require(B + 'utils/qr.js');
const { createInitialData } = require(B + 'store/appData.js');

const bytes = (s) => new Uint8Array(Buffer.from(s));

function service(iterations = 10) {
  const state = { raw: null, clock: 1_700_000_000_000 };
  const deps = {
    read: async () => state.raw,
    write: async (v) => { state.raw = v; },
    randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
    deriveKey: async (p, salt, n) => new Uint8Array(crypto.pbkdf2Sync(p, salt, n, 32, 'sha256')),
    iterations,
    now: () => state.clock,
  };
  return { s: new AccountService(deps), state, deps };
}
const ADMIN = { name: 'Admin', username: 'office', password: 'green lamp river' };
async function ready() {
  const x = service();
  const r = await x.s.setUp(ADMIN);
  return { ...x, admin: r.account };
}

test('our PBKDF2 matches Node for short, long, empty and Malayalam passwords', async () => {
  for (const [p, salt, n] of [['password', 'salt', 1], ['password', 'salt', 4096], ['x'.repeat(200), 'y'.repeat(70), 50], ['', 'salt', 3], ['മലയാളം പാസ്', 'abc', 1000], ['a'.repeat(64), 'b'.repeat(51), 7], ['a'.repeat(65), 'b'.repeat(52), 7]]) {
    const ours = Buffer.from(await pbkdf2Sha256(bytes(p), bytes(salt), n)).toString('hex');
    assert.equal(ours, crypto.pbkdf2Sync(p, salt, n, 32, 'sha256').toString('hex'), `${p.length}/${salt.length}/${n}`);
  }
});

test('passwords are never stored, and equal passwords look different', async () => {
  const { s, state, admin } = await ready();
  await s.create(admin, { name: 'A', username: 'asha1', role: 'ASHA', password: ADMIN.password });
  assert.ok(!state.raw.includes(ADMIN.password));
  const [a, b] = JSON.parse(state.raw).accounts.map((x) => x.credential);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  const signed = await s.signIn('office', ADMIN.password);
  assert.ok(!JSON.stringify(signed).includes(a.hash));
  assert.ok(!JSON.stringify(await s.list(admin)).includes('credential'));
});

test('sign-in: right, wrong and unknown names', async () => {
  const { s } = await ready();
  assert.equal((await s.signIn(' OFFICE ', ADMIN.password)).ok, true);
  assert.deepEqual(await s.signIn('office', 'nope'), { ok: false, error: 'wrong' });
  assert.deepEqual(await s.signIn('nobody', 'nope'), { ok: false, error: 'wrong' });
  assert.equal((await s.signIn('__proto__', 'nope')).ok, false);
});

test('repeated wrong tries lock the name for longer each time, even for the right password', async () => {
  const { s, state } = await ready();
  for (let i = 0; i < 4; i++) assert.equal((await s.signIn('office', 'bad')).error, 'wrong');
  assert.deepEqual(await s.signIn('office', 'bad'), { ok: false, error: 'locked', waitSeconds: 30 });
  assert.equal((await s.signIn('office', ADMIN.password)).error, 'locked');
  state.clock += 31_000;
  assert.equal((await s.signIn('office', 'bad')).waitSeconds, 60);
  state.clock += 61_000;
  assert.equal((await s.signIn('office', ADMIN.password)).ok, true);
  assert.equal((await s.signIn('office', 'bad')).error, 'wrong');
});

test('many tries at once cannot slip past the lock', async () => {
  const { s } = await ready();
  const all = await Promise.all(Array.from({ length: 12 }, () => s.signIn('office', 'bad')));
  assert.equal(all.filter((r) => r.error === 'wrong').length, 4);
});

test('setup works once only', async () => {
  const { s } = await ready();
  assert.equal((await s.setUp({ ...ADMIN, username: 'second' })).error, 'not_allowed');
});

test('only the right role can create, reset or switch off an account', async () => {
  const { s, admin } = await ready();
  const make = (actor, role, username, extra = {}) => s.create(actor, { name: username, username, role, password: 'temp pass 42', ...extra });
  const asha = (await make(admin, 'ASHA', 'asha1', { ward: 'Ward 4', jobTitle: ' Anganwadi worker ' })).account;
  assert.equal(asha.jobTitle, 'Anganwadi worker');
  assert.equal((await make(admin, 'HI', 'hi1', { jobTitle: ' ' })).account.jobTitle, undefined);
  assert.equal(asha.mustChange, true);
  assert.equal((await make(admin, 'CITIZEN', 'fam0')).error, 'not_allowed');
  assert.equal((await make(asha, 'ADMIN', 'sneaky')).error, 'not_allowed');
  assert.equal((await make(asha, 'ASHA', 'sneaky')).error, 'not_allowed');
  const family = (await make(asha, 'CITIZEN', 'fam1', { householdId: 'hh_1' })).account;
  assert.equal(family.householdId, 'hh_1');
  assert.equal((await make(family, 'CITIZEN', 'fam2')).error, 'not_allowed');
  assert.equal((await s.reset(asha, admin.id)).error, 'not_allowed');
  assert.equal((await s.setDisabled(family, asha.id, true)).error, 'not_allowed');
  assert.equal((await s.setDisabled(admin, admin.id, true)).error, 'last_admin');
  await s.setDisabled(admin, asha.id, true);
  assert.equal((await s.signIn('asha1', 'temp pass 42')).error, 'disabled');
  assert.equal((await s.signIn('asha1', 'guess')).error, 'wrong');
});

test('a reset gives a temporary password that must be changed, and the old one stops', async () => {
  const { s, admin } = await ready();
  const { account } = await s.create(admin, { name: 'A', username: 'asha1', role: 'ASHA', password: 'temp pass 42' });
  const { password } = await s.reset(admin, account.id);
  assert.match(password, /^[a-z2-9]{10}$/);
  assert.equal((await s.signIn('asha1', 'temp pass 42')).ok, false);
  assert.equal((await s.signIn('asha1', password)).account.mustChange, true);
  assert.equal((await s.changePassword(account.id, 'wrong one', 'brand new words')).error, 'wrong');
  assert.equal((await s.changePassword(account.id, password, password)).error, 'password_same');
  assert.equal((await s.changePassword(account.id, password, 'brand new words')).account.mustChange, false);
  assert.equal((await s.signIn('asha1', 'brand new words')).ok, true);
});

test('weak passwords and bad usernames are refused', async () => {
  assert.equal(passwordProblem('short', 'u'), 'password_short');
  for (const p of ['password', 'Password123!', '12345678', 'aaaaaaaaaa', 'sunitha2026']) assert.equal(passwordProblem(p, 'sunitha'), 'password_common', p);
  assert.equal(passwordProblem('blue kettle hill', 'sunitha'), null);
  const { s, admin } = await ready();
  for (const u of ['ab', 'has space', 'x'.repeat(31), '<b>hi</b>']) assert.equal((await s.create(admin, { name: 'A', username: u, role: 'HI', password: 'temp pass 42' })).error, 'username_invalid', u);
  assert.equal((await s.create(admin, { name: 'A', username: 'Office', role: 'HI', password: 'temp pass 42' })).error, 'username_taken');
});

test('an older, weaker hash is strengthened at the next sign-in', async () => {
  const x = service(10);
  await x.s.setUp(ADMIN);
  const stronger = new AccountService({ ...x.deps, iterations: 50 });
  assert.equal((await stronger.signIn('office', ADMIN.password)).ok, true);
  assert.equal(JSON.parse(x.state.raw).accounts[0].credential.iterations, 50);
  assert.equal((await stronger.signIn('office', ADMIN.password)).ok, true);
});

test('storage: only changed collections are written, long ones are split, a gap is an error', async () => {
  const map = new Map();
  let writes = 0;
  const kv = { getItem: async (k) => map.get(k) ?? null, setItem: async (k, v) => { writes++; map.set(k, v); }, removeItem: async (k) => { map.delete(k); } };
  const fields = ['a', 'b', 'c'];
  const store = new ChunkedStore(kv, 'x', fields);
  const data = { a: ['സഹായ'.repeat(200_000)], b: [1], c: true };
  assert.equal(await store.save(data), 3);
  assert.ok([...map.values()].every((v) => v.length <= 250_000));
  assert.equal(await store.save(data), 0);
  writes = 0;
  assert.equal(await store.save({ ...data, b: [2] }), 1);
  assert.equal(writes, 2);
  assert.deepEqual(await new ChunkedStore(kv, 'x', fields).load(), { ...data, b: [2] });
  await store.save({ ...data, a: [], b: [2] });
  assert.equal([...map.keys()].filter((k) => k.startsWith('x:a')).length, 1);
  map.delete('x:b:0');
  await assert.rejects(new ChunkedStore(kv, 'x', fields).load());
});

test('saved data has no signed-in person in it', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/storage/offlineStore.ts'), 'utf8');
  const list = src.slice(src.indexOf('const FIELDS'), src.indexOf('];'));
  const missing = Object.keys(createInitialData()).filter((k) => !list.includes(`'${k}'`));
  assert.deepEqual(missing, ['session']);
});

test('household card code: fixed size, no personal details, reads back', () => {
  const m = qrMatrix(cardCode('hh_lq3k2x9ab4'));
  assert.equal(m.length, 29);
  assert.equal(householdFromCode(' sahaaya:hh_001 '), 'hh_001');
  assert.equal(householdFromCode('https://example.com'), null);
  assert.throws(() => qrMatrix('x'.repeat(43)));
});

test('an ordinary sign-in writes nothing; one after a wrong try clears the count', async () => {
  const { s, state } = await ready();
  const before = state.raw;
  await s.signIn('office', ADMIN.password);
  assert.equal(state.raw, before);
  await s.signIn('office', 'wrong one');
  assert.notEqual(state.raw, before);
  await s.signIn('office', ADMIN.password);
  assert.deepEqual(JSON.parse(state.raw).failures, {});
});

test('demo accounts: one of each type, and never added over existing accounts', async () => {
  const { DEMO_ADMIN, DEMO_USERS, DEMO_PASSWORD } = require(B + 'auth/demo.js');
  const x = service();
  assert.equal((await x.s.setUp(DEMO_ADMIN, DEMO_USERS, true)).ok, true);
  assert.equal(await x.s.isDemo(), true);
  assert.equal(x.state.raw.includes(DEMO_PASSWORD), false);
  const roles = [];
  for (const d of [DEMO_ADMIN, ...DEMO_USERS]) {
    const r = await x.s.signIn(d.username, DEMO_PASSWORD);
    assert.equal(r.ok, true);
    assert.equal(r.account.mustChange, false);
    roles.push(r.account.role);
  }
  assert.deepEqual(roles, ['ADMIN', 'ASHA', 'HI', 'CITIZEN']);
  const real = await ready();
  assert.equal((await real.s.setUp(DEMO_ADMIN, DEMO_USERS, true)).error, 'not_allowed');
  assert.equal(await real.s.isDemo(), false);
});

/** The same four calls expo-sqlite offers, on a real SQLite database. */
function sqlite(file = ':memory:') {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  return {
    raw: db,
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params) => db.prepare(sql).run(...params),
    getAllAsync: async (sql) => db.prepare(sql).all(),
    withTransactionAsync: async (work) => {
      db.exec('BEGIN');
      try { await work(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('SQLite: every record comes back, and only changed rows are written', async () => {
  const { SqlStore } = require(B + 'storage/sqlStore.js');
  const { session: _s, ...data } = createInitialData();
  const fields = Object.keys(data);
  const db = sqlite();
  const store = new SqlStore(db, fields);
  await store.prepare();
  assert.equal(await store.load(), null);
  await store.save(data);
  assert.equal(await store.save(data), 0);
  const reopen = async () => { const s = new SqlStore(db, fields); await s.prepare(); return s.load(); };
  assert.deepEqual(await reopen(), plain(data));
  const count = (sql) => db.raw.prepare(sql).get().n;
  assert.equal(count('SELECT count(*) n FROM households'), 8);
  assert.equal(count("SELECT count(*) n FROM members m JOIN households h ON h.id = m.household_id WHERE h.ward = 'Ward 4'"), data.members.filter((m) => data.households.find((h) => h.id === m.householdId).ward === 'Ward 4').length);

  // One edit, one added at the front, one added at the end: three rows.
  const [a, ...rest] = data.members;
  let next = { ...data, members: [{ ...a, id: 'front' }, { ...a, name: "O'Brien; DROP TABLE members" }, ...rest, { ...a, id: 'end' }] };
  assert.equal(await store.save(next), 3);
  assert.deepEqual(await reopen(), plain(next));
  // Taking one out and reordering.
  next = { ...next, members: [...next.members].reverse().slice(1), isOnline: false };
  await store.save(next);
  assert.deepEqual(await reopen(), plain(next));
  next = { ...next, members: [next.members[0], { ...a, id: 'middle' }, ...next.members.slice(1)] };
  await store.save(next);
  assert.deepEqual(await reopen(), plain(next));
  // More rows than fit in one statement.
  next = { ...next, members: Array.from({ length: 1234 }, (_, i) => ({ ...a, id: `m${i}` })) };
  await store.save(next);
  assert.deepEqual(await reopen(), plain(next));
  await store.clear();
  assert.equal(await reopen(), null);
  assert.equal(count('SELECT count(*) n FROM members'), 0);
});

test('SQLite: a save that fails halfway leaves the earlier records alone, and can be tried again', async () => {
  const { SqlStore } = require(B + 'storage/sqlStore.js');
  const { session: _s, ...data } = createInitialData();
  const fields = Object.keys(data);
  const db = sqlite();
  const store = new SqlStore(db, fields);
  await store.prepare();
  await store.save(data);
  const run = db.runAsync;
  let left = 1;
  db.runAsync = async (...x) => { if (left-- === 0) throw new Error('disk full'); return run(...x); };
  const next = { ...data, households: data.households.map((h) => ({ ...h, ward: 'Ward 9' })), members: data.members.slice(1) };
  await assert.rejects(store.save(next));
  assert.deepEqual(await new SqlStore(db, fields).load(), plain(data));
  db.runAsync = run;
  await store.save(next);
  assert.deepEqual(await new SqlStore(db, fields).load(), plain(next));
});

test('a new device has schemes but no families; removing families keeps rules and leaves a trace', () => {
  const { createEmptyData, removeFamilies } = require(B + 'store/appData.js');
  const empty = createEmptyData();
  assert.equal(empty.households.length + empty.members.length + empty.applications.length + empty.grievances.length, 0);
  assert.ok(empty.schemes.length > 0 && empty.rules.length > 0);
  const data = { ...createInitialData(), rules: createInitialData().rules.slice(1) };
  const after = removeFamilies(data);
  assert.equal(after.households.length + after.members.length + after.reminders.length, 0);
  assert.equal(after.rules, data.rules);
  assert.match(after.auditLog[0].details, /^8 households/);
});

test('a citizen can sign up for a matched family only, never as staff, and guessing is locked', async () => {
  const { s, state, admin } = await ready();
  const me = { name: 'Rajan', username: 'rajan1', password: 'green boat 77', role: 'ADMIN' };
  for (let i = 0; i < 4; i++) assert.equal((await s.signUp(me, undefined)).error, 'no_match');
  assert.deepEqual(await s.signUp(me, undefined), { ok: false, error: 'locked', waitSeconds: 30 });
  assert.equal((await s.signUp(me, 'hh_1')).error, 'locked');
  state.clock += 31_000;
  const { account } = await s.signUp(me, 'hh_1');
  assert.deepEqual([account.role, account.householdId, account.mustChange], ['CITIZEN', 'hh_1', false]);
  assert.equal((await s.signIn('rajan1', me.password)).ok, true);
  assert.equal((await s.signUp(me, 'hh_1')).error, 'username_taken');
  const officer = (await s.create(admin, { name: 'O', username: 'off1', role: 'ASHA', ward: 'Ward 4', password: 'temp pass 42' })).account;
  await s.setDisabled(officer, account.id, true);
  assert.equal((await s.signUp({ ...me, username: 'rajan2' }, 'hh_1')).error, 'disabled');
});
