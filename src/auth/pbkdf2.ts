/**
 * PBKDF2-HMAC-SHA256 in plain TypeScript, for places without a built-in version: React Native, and browsers
 * on a page that is not served over HTTPS or localhost. Checked against Node's implementation in the tests.
 * Everywhere else the platform's own WebCrypto is used.
 */

import { compress } from './sha256Block';

const START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
/** Pads bytes into 16-word blocks. `prefix` is the number of bytes already hashed. */
function blocks(data: Uint8Array, prefix = 0): Int32Array {
  const size = Math.ceil((data.length + 9) / 64) * 16;
  const out = new Int32Array(size);
  data.forEach((byte, i) => (out[i >> 2] |= byte << (24 - (i % 4) * 8)));
  out[data.length >> 2] |= 0x80 << (24 - (data.length % 4) * 8);
  const bits = (data.length + prefix) * 8;
  out[size - 2] = Math.floor(bits / 0x100000000);
  out[size - 1] = bits >>> 0;
  return out;
}

function hashFrom(start: Int32Array, padded: Int32Array): Int32Array {
  const state = new Int32Array(start);
  for (let i = 0; i < padded.length; i += 16) compress(state, padded.subarray(i, i + 16));
  return state;
}

const toBytes = (words: Int32Array) => Uint8Array.from({ length: words.length * 4 }, (_, i) => (words[i >> 2] >>> (24 - (i % 4) * 8)) & 255);

/** Returns 32 bytes. Pauses regularly so the screen does not freeze. */
export async function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const initial = new Int32Array(START);
  const key = new Uint8Array(64);
  key.set(password.length > 64 ? toBytes(hashFrom(initial, blocks(password))) : password);
  const pad = (byte: number) => {
    const state = new Int32Array(START);
    const block = new Int32Array(16);
    key.forEach((k, i) => (block[i >> 2] |= (k ^ byte) << (24 - (i % 4) * 8)));
    compress(state, block);
    return state;
  };
  const inner = pad(0x36);
  const outer = pad(0x5c);

  // A 32-byte message after the 64-byte key block always pads to the same single block.
  const block = new Int32Array(16);
  block[8] = 0x80000000;
  block[15] = 96 * 8;
  const state = new Int32Array(8);
  const hmac = (message: Int32Array) => {
    block.set(message);
    state.set(inner);
    compress(state, block);
    block.set(state);
    state.set(outer);
    compress(state, block);
  };

  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  block.set(hashFrom(inner, blocks(first, 64)));
  state.set(outer);
  compress(state, block);

  const u = new Int32Array(state);
  const result = new Int32Array(state);
  let last = Date.now();
  for (let i = 1; i < iterations; i++) {
    hmac(u);
    u.set(state);
    for (let j = 0; j < 8; j++) result[j] ^= u[j];
    if (i % 2000 === 0 && Date.now() - last > 40) {
      await new Promise((r) => setTimeout(r, 0));
      last = Date.now();
    }
  }
  return toBytes(result);
}
