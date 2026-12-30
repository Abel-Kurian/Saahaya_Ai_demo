const { createHash, pbkdf2, randomBytes, randomInt } = require('node:crypto');
const { promisify } = require('node:util');
const { cleanUsername, passwordProblem } = require('../.build/auth/accounts.js');

/** OWASP's figure for PBKDF2-HMAC-SHA256. */
const ITERATIONS = 600_000;
const slow = promisify(pbkdf2);

/** Turns a typed password into the key that is stored or compared. An empty salt still costs the same time. */
const keyFor = async (password, salt, iterations) =>
  (await slow(password.normalize('NFKC').slice(0, 128), Buffer.from(salt ?? '00'.repeat(16), 'hex'), iterations ?? ITERATIONS, 32, 'sha256')).toString('hex');

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return { algorithm: 'pbkdf2-sha256', iterations: ITERATIONS, salt, hash: await keyFor(password, salt) };
}

/** Ten characters from an alphabet without look-alikes (no 0/O, 1/l/I). */
function temporaryPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const out = Array.from({ length: 10 }, () => letters[randomInt(letters.length)]).join('');
  return passwordProblem(out, '') ? temporaryPassword() : out;
}

const newToken = () => randomBytes(32).toString('base64url');
const fingerprint = (token) => createHash('sha256').update(token).digest('hex');

module.exports = { keyFor, hashPassword, temporaryPassword, newToken, fingerprint, cleanUsername, problemWith: passwordProblem };
