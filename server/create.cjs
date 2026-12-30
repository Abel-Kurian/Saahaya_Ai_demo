const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');
const { fill } = require('./sample.cjs');
const { hashPassword } = require('./passwords.cjs');

const sql = (file) => readFileSync(join(__dirname, file), 'utf8');

/**
 * Makes the database, its two logins, the tables and the access rules, then adds the invented families.
 * `admin` is how to reach PostgreSQL as its own administrator. Returns the password made for the server.
 */
async function createDatabase(admin, database, demoPassword) {
  const root = new Client({ ...admin, database: 'postgres' });
  await root.connect();
  const password = randomBytes(24).toString('base64url');
  try {
    const { rows } = await root.query("select 1 from pg_database where datname = $1 union all select 1 from pg_roles where rolname in ('sahaaya_owner', 'sahaaya_server')", [database]);
    if (rows.length) throw new Error('Sahaaya is already set up here. Nothing was changed.');
    await root.query('create role sahaaya_owner nologin');
    await root.query(`create role sahaaya_server login nosuperuser nocreatedb nocreaterole nobypassrls password ${root.escapeLiteral(password)}`);
    await root.query(`create database ${root.escapeIdentifier(database)} owner sahaaya_owner template template0 encoding 'UTF8'`);
    await root.query(`revoke all on database ${root.escapeIdentifier(database)} from public`);
    await root.query(`grant connect on database ${root.escapeIdentifier(database)} to sahaaya_server`);
  } finally {
    await root.end();
  }
  const db = new Client({ ...admin, database });
  await db.connect();
  try {
    await db.query('begin');
    await db.query('set local role sahaaya_owner');
    await db.query(sql('tables.sql'));
    await db.query(sql('access.sql'));
    await db.query(sql('signin.sql'));
    await fill(db, await hashPassword(demoPassword));
    await db.query('commit');
  } catch (e) {
    await db.end();
    // Everything dropped here was made a moment ago, by this run.
    const undo = new Client({ ...admin, database: 'postgres' });
    await undo.connect();
    await undo.query(`drop database ${undo.escapeIdentifier(database)}`);
    await undo.query('drop role sahaaya_server, sahaaya_owner');
    await undo.end();
    throw e;
  }
  await db.end();
  return password;
}

module.exports = { createDatabase };
