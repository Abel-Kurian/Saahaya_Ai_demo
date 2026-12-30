/** The program between the phones and PostgreSQL. It checks each request and passes on who is asking. */
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { Pool, types } = require('pg');
const passwords = require('./passwords.cjs');
const records = require('./records.cjs');
const { Refused, isRecord } = records;

// Dates stay as YYYY-MM-DD text, and counts and amounts become numbers.
const dates = 1082, bigints = 20, decimals = 1700;
types.setTypeParser(dates, (v) => v);
types.setTypeParser(bigints, Number);
types.setTypeParser(decimals, Number);

const BIGGEST_REQUEST = 256 * 1024;
/** Sign-in attempts a minute from one address. Checking a password is slow on purpose, so this also stops floods. */
const TRIES_A_MINUTE = 30;

/** What PostgreSQL said no to, in words the app can act on. Its own message can hold private values, so it is not passed on. */
const DATABASE_ERRORS = { 42501: [403, 'not_allowed'], 23505: [409, 'already_exists'], 23514: [400, 'bad_value'], 23502: [400, 'missing_value'], 23503: [400, 'unknown_record'] };

const text = (v, max = 200) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Refused(400, 'bad_request');
  return v;
};

function createServer(connection) {
  const pool = new Pool({ max: 10, ...connection, options: '-c TimeZone=Asia/Kolkata -c statement_timeout=10000' });
  pool.on('error', (e) => console.error('Database connection lost:', e.code));
  const tries = new Map();

  function slowDown(address) {
    const now = Date.now();
    for (const [a, t] of tries) if (t.until < now) tries.delete(a);
    const t = tries.get(address) ?? { count: 0, until: now + 60_000 };
    tries.set(address, t);
    if (++t.count > TRIES_A_MINUTE) throw new Refused(429, 'too_many_tries', { waitSeconds: Math.ceil((t.until - now) / 1000) });
  }

  /** Runs one request in a transaction: all of it is saved, or none. */
  async function withDatabase(token, work) {
    const db = await pool.connect();
    let broken;
    try {
      await db.query('begin');
      await db.query("select set_config('app.session', $1, true)", [token ? passwords.fingerprint(token) : '']);
      const out = await work(db);
      await db.query('commit');
      return out;
    } catch (e) {
      await db.query('rollback').catch((x) => (broken = x));
      throw e;
    } finally {
      db.release(broken);
    }
  }
  const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];
  const whoAmI = async (db) => {
    const me = await one(db, 'select * from who_am_i()');
    if (!me.id) throw new Refused(401, 'signed_out');
    return { id: me.id, username: me.username, name: me.name, role: me.role, jobTitle: me.job_title ?? undefined, ward: me.ward ?? undefined, householdId: me.household_id ?? undefined, panchayat: me.panchayat, mustChange: me.must_change };
  };
  /** The outcome is returned, not thrown, so that a counted mistake is still saved. */
  const outcome = ({ result, wait }) => {
    if (result === 'ok') return;
    throw new Refused(result === 'locked' ? 429 : result === 'username_taken' ? 409 : 401, result, wait ? { waitSeconds: wait } : undefined);
  };
  const newPassword = (password, username) => {
    const problem = passwords.problemWith(text(password, 1000), username);
    if (problem) throw new Refused(400, problem);
    return passwords.hashPassword(password);
  };
  const signedIn = async (token) => ({ token, account: await withDatabase(token, whoAmI) });

  // ---------- Without being signed in ----------
  const open = {
    'GET /health': async () => withDatabase(null, async (db) => { await db.query('select 1'); return { ok: true }; }),
    'POST /sign-in': async ({ body, address }) => {
      slowDown(address);
      const username = passwords.cleanUsername(text(body.username));
      const password = text(body.password, 1000);
      const start = await withDatabase(null, (db) => one(db, 'select * from sign_in_start($1)', [username]));
      if (start.wait) throw new Refused(429, 'locked', { waitSeconds: start.wait });
      const key = await passwords.keyFor(password, start.salt, start.iterations);
      const token = passwords.newToken();
      outcome(await withDatabase(null, (db) => one(db, 'select * from sign_in($1, $2, $3)', [username, key, passwords.fingerprint(token)])));
      return signedIn(token);
    },
    'POST /sign-up': async ({ body, address }) => {
      slowDown(address);
      const username = passwords.cleanUsername(text(body.username));
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) throw new Refused(400, 'username_invalid');
      const args = [text(body.familyCode), text(body.phone), text(body.name).trim(), username];
      const made = await newPassword(body.password, username);
      const token = passwords.newToken();
      outcome(await withDatabase(null, (db) => one(db, 'select * from sign_up($1, $2, $3, $4, $5, $6, $7, $8)', [...args, made.salt, made.iterations, made.hash, passwords.fingerprint(token)])));
      return signedIn(token);
    },
  };

  // ---------- Signed in, even with a temporary password ----------
  const early = {
    'GET /me': async ({ me }) => me,
    'POST /sign-out': async ({ db }) => { await db.query('select sign_out()'); return { ok: true }; },
  };

  // ---------- Signed in ----------
  const list = Object.keys(records.LISTS).join('|');
  const kinds = Object.keys(records.VERSIONED).join('|');
  const full = [
    ['GET', /^\/records$/, ({ db, me }) => records.everything(db, me.role)],
    ['PUT', new RegExp(`^/(${kinds})/([\\w-]{1,80})$`), ({ db, body }, kind, id) => records.save(db, kind, id, body)],
    ['PUT', new RegExp(`^/members/([\\w-]{1,80})/(${list})$`), ({ db, body }, id, name) => records.putInList(db, name, id, body)],
    ['DELETE', new RegExp(`^/members/([\\w-]{1,80})/(${list})/([^/]{1,200})$`), ({ db }, id, name, key) => records.removeFromList(db, name, id, key)],
    ['DELETE', /^\/follow-ups\/([\w-]{1,80})$/, ({ db }, id) => records.removeFollowUp(db, id)],
    ['POST', /^\/grievances$/, ({ db, body }) => records.addGrievance(db, body)],
    ['PATCH', /^\/grievances\/([\w-]{1,80})$/, ({ db, body }, id) => records.updateGrievance(db, id, body)],
    ['POST', /^\/rules$/, ({ db, body }) => records.publishRule(db, body)],
    ['GET', /^\/audit$/, async ({ db }) => (await db.query(
      `select l.at, a.name as "by", l.action, l.table_name as "table", l.row_id as "record", l.columns from audit_log l left join accounts a on a.id = l.account_id order by l.id desc limit 300`)).rows],
    ['GET', /^\/accounts$/, async ({ db, me }) => (await db.query(
      `select a.id, a.username, a.name, a.role, a.job_title as "jobTitle", w.name as ward, a.household_id as "householdId", a.must_change as "mustChange", a.disabled, a.created_on as "createdOn"
       from accounts a left join wards w on w.id = a.ward_id where a.id <> $1 order by a.name`, [me.id])).rows],
    ['POST', /^\/accounts$/, async ({ db, body }) => {
      const username = passwords.cleanUsername(text(body.username));
      const role = text(body.role);
      const id = `acc_${randomUUID()}`;
      await db.query(
        `insert into accounts (id, panchayat_id, username, name, role, job_title, ward_id, household_id)
         values ($1, my_panchayat(), $2, $3, $4, $5, (select id from wards where name = $6 and panchayat_id = my_panchayat()), $7)`,
        [id, username, text(body.name).trim(), role, body.jobTitle || null, role === 'ASHA' ? text(body.ward) : null, role === 'CITIZEN' ? text(body.householdId) : null]);
      return { id, password: await temporary(db, id) };
    }],
    ['POST', /^\/accounts\/([\w-]{1,80})\/reset$/, async ({ db }, id) => ({ password: await temporary(db, id) })],
    ['PATCH', /^\/accounts\/([\w-]{1,80})$/, async ({ db, body }, id) => {
      if (typeof body.disabled !== 'boolean') throw new Refused(400, 'bad_request');
      const { rowCount } = await db.query('update accounts set disabled = $2 where id = $1', [id, body.disabled]);
      if (!rowCount) throw new Refused(404, 'not_found');
      return { ok: true };
    }],
  ];
  /** Shown once to the person who asked for it, and stored only as a hash. */
  async function temporary(db, id) {
    const password = passwords.temporaryPassword();
    const made = await passwords.hashPassword(password);
    const { ok } = await one(db, 'select give_temporary_password($1, $2, $3, $4) as ok', [id, made.salt, made.iterations, made.hash]);
    if (!ok) throw new Refused(403, 'not_allowed');
    return password;
  }

  async function changePassword(token, body, address) {
    slowDown(address);
    const { me, start } = await withDatabase(token, async (db) => {
      const who = await whoAmI(db);
      return { me: who, start: await one(db, 'select * from sign_in_start($1)', [who.username]) };
    });
    if (text(body.current, 1000) === body.next) throw new Refused(400, 'password_same');
    const made = await newPassword(body.next, me.username);
    const key = await passwords.keyFor(body.current, start.salt, start.iterations);
    outcome(await withDatabase(token, (db) => one(db, 'select * from change_password($1, $2, $3, $4)', [key, made.salt, made.iterations, made.hash])));
    return { ok: true };
  }

  async function answer(req) {
    const { pathname } = new URL(req.url, 'http://x');
    const route = `${req.method} ${pathname}`;
    const address = req.socket.remoteAddress;
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    if (open[route]) return open[route]({ body, address });

    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new Refused(401, 'signed_out');
    if (route === 'POST /password') return changePassword(token, body, address);
    return withDatabase(token, async (db) => {
      const me = await whoAmI(db);
      if (early[route]) return early[route]({ db, me });
      if (me.mustChange) throw new Refused(403, 'choose_new_password');
      for (const [method, path, run] of full) {
        const match = method === req.method && path.exec(pathname);
        if (match) return run({ db, me, body }, ...match.slice(1).map(decodeURIComponent));
      }
      throw new Refused(404, 'not_found');
    });
  }

  const server = http.createServer(async (req, res) => {
    // The web version of the app, when it is served from another address. Phones do not need this.
    if (process.env.ALLOW_ORIGIN) res.setHeader('access-control-allow-origin', process.env.ALLOW_ORIGIN);
    if (process.env.ALLOW_ORIGIN && req.method === 'OPTIONS') {
      return res.writeHead(204, { 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' }).end();
    }
    let status = 200, reply;
    try {
      reply = await answer(req);
    } catch (e) {
      if (e instanceof Refused) [status, reply] = [e.status, e.body];
      else if (DATABASE_ERRORS[e.code] || /^22/.test(e.code ?? '')) {
        const [s, error] = DATABASE_ERRORS[e.code] ?? [400, 'bad_value'];
        [status, reply] = [s, { error }];
      } else if (e instanceof URIError) [status, reply] = [400, { error: 'bad_request' }];
      else {
        console.error(`${req.method} failed:`, e.code ?? '', e.message);
        [status, reply] = [500, { error: 'server_problem' }];
      }
    }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status === 413 && { connection: 'close' }) });
    res.end(JSON.stringify(reply));
  });
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;
  server.on('close', () => pool.end());
  return server;
}

async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused(415, 'json_only');
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > BIGGEST_REQUEST) throw new Refused(413, 'too_big');
    parts.push(part);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (isRecord(body)) return body;
  } catch {}
  throw new Refused(400, 'bad_request');
}

if (require.main === module) {
  try {
    process.loadEnvFile(require('node:path').join(__dirname, '.env.local'));
  } catch {
    console.error('Run "npm run setup" first. It makes the database and server/.env.local.');
    process.exit(1);
  }
  // Only this computer can reach it unless HOST says otherwise. It must sit behind HTTPS before any phone uses it for real.
  const { HOST = '127.0.0.1', PORT = 4000 } = process.env;
  createServer({}).listen(Number(PORT), HOST, () => console.log(`Sahaaya server is running at http://${HOST}:${PORT}`));
}

module.exports = { createServer };
