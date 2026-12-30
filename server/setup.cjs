/** Run once, by a person:  npm run setup  (from the server folder). It asks for two passwords. */
const { writeFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { createDatabase } = require('./create.cjs');
const { problemWith } = require('./passwords.cjs');

/** Reads a line without showing it. The password is used once and never saved. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY) return reject(new Error('Run this in a normal PowerShell window, so the password can be typed.'));
    process.stdout.write(question);
    input.setRawMode(true).setEncoding('utf8').resume();
    let text = '';
    const read = (chunk) => {
      for (const c of chunk) {
        if (c === '\u0003') process.exit(1);
        if (c === '\r' || c === '\n') {
          input.off('data', read).setRawMode(false).pause();
          process.stdout.write('\n');
          return resolve(text);
        }
        text = c === '\b' || c === '\u007f' ? text.slice(0, -1) : text + c;
      }
    };
    input.on('data', read);
  });
}

const file = join(__dirname, '.env.local');

(async () => {
  if (existsSync(file)) throw new Error('server/.env.local already exists, so setup has been run before. Nothing was changed.');
  const password = await askHidden('PostgreSQL password (nothing shows while you type): ');
  const demo = await askHidden('Choose a NEW password for the invented sign-ins (sunitha, biju, admin, rajan): ');
  if (problemWith(demo, 'sunitha')) throw new Error('Use at least 8 characters, and nothing too easy to guess. Nothing was changed.');
  const made = await createDatabase({ host: 'localhost', port: 5432, user: 'postgres', password }, 'sahaaya', demo);
  // The server's own limited login. Git ignores this file.
  writeFileSync(file, `PGHOST=localhost\nPGPORT=5432\nPGDATABASE=sahaaya\nPGUSER=sahaaya_server\nPGPASSWORD=${made}\n`, { mode: 0o600 });
  console.log('Done. The sahaaya database is ready, with the invented families in it.');
})().catch((e) => {
  console.error(e.code === '28P01' ? 'That password was not right. Nothing was changed.' : e.message);
  process.exit(1);
});
