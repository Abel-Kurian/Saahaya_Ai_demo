/** A temporary PostgreSQL that is made for the tests and thrown away. It never touches the real one. */
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createDatabase } = require('../create.cjs');

const BIN = process.env.PG_BIN ?? 'D:/PostgreSql/bin';
const DEMO_PASSWORD = 'mango-river-42';

async function startTemporary(port) {
  const dir = mkdtempSync(join(tmpdir(), 'sahaaya-test-'));
  const data = join(dir, 'data');
  const run = (name, ...args) => execFileSync(join(BIN, name), args, { stdio: 'ignore' });
  const admin = { host: '127.0.0.1', port, user: 'postgres' };
  const stop = () => {
    try { run('pg_ctl', '-D', data, '-m', 'immediate', '-w', 'stop'); } catch {}
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  try {
    run('initdb', '-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync');
    run('pg_ctl', '-D', data, '-w', '-l', join(dir, 'log'), '-o', `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off`, 'start');
    const password = await createDatabase(admin, 'sahaaya', DEMO_PASSWORD);
    return { admin, server: { ...admin, user: 'sahaaya_server', password, database: 'sahaaya' }, stop };
  } catch (e) {
    stop();
    throw e;
  }
}

module.exports = { startTemporary, DEMO_PASSWORD };
