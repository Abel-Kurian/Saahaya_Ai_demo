/**
 * PBKDF2-HMAC-SHA256 in plain TypeScript, for places without a built-in version: React Native, and browsers
 * on a page that is not served over HTTPS or localhost. Checked against Node's implementation in the tests.
 * Everywhere else the platform's own WebCrypto is used.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const w = new Uint32Array(64);

/** One SHA-256 compression step over a 16-word block. */
function compress(state: Uint32Array, block: Uint32Array): void {
  w.set(block.subarray(0, 16));
  for (let i = 16; i < 64; i++) {
    const a = w[i - 15];
    const b = w[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = state[0] | 0, b = state[1] | 0, c = state[2] | 0, d = state[3] | 0;
  let e = state[4] | 0, f = state[5] | 0, g = state[6] | 0, h = state[7] | 0;
  for (let i = 0; i < 64; i++) {
    const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  state[0] += a; state[1] += b; state[2] += c; state[3] += d;
  state[4] += e; state[5] += f; state[6] += g; state[7] += h;
}

/** Pads bytes into 16-word blocks. `prefix` is the number of bytes already hashed. */
function blocks(data: Uint8Array, prefix = 0): Uint32Array {
  const size = Math.ceil((data.length + 9) / 64) * 16;
  const out = new Uint32Array(size);
  data.forEach((byte, i) => (out[i >> 2] |= byte << (24 - (i % 4) * 8)));
  out[data.length >> 2] |= 0x80 << (24 - (data.length % 4) * 8);
  const bits = (data.length + prefix) * 8;
  out[size - 2] = Math.floor(bits / 0x100000000);
  out[size - 1] = bits >>> 0;
  return out;
}

function hashFrom(start: Uint32Array, padded: Uint32Array): Uint32Array {
  const state = new Uint32Array(start);
  for (let i = 0; i < padded.length; i += 16) compress(state, padded.subarray(i, i + 16));
  return state;
}

const toBytes = (words: Uint32Array) => Uint8Array.from({ length: words.length * 4 }, (_, i) => words[i >> 2] >>> (24 - (i % 4) * 8));

/** Returns 32 bytes. Pauses regularly so the screen does not freeze. */
export async function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const initial = new Uint32Array(START);
  const key = new Uint8Array(64);
  key.set(password.length > 64 ? toBytes(hashFrom(initial, blocks(password))) : password);
  const pad = (byte: number) => {
    const state = new Uint32Array(START);
    const block = new Uint32Array(16);
    key.forEach((k, i) => (block[i >> 2] |= (k ^ byte) << (24 - (i % 4) * 8)));
    compress(state, block);
    return state;
  };
  const inner = pad(0x36);
  const outer = pad(0x5c);

  // A 32-byte message after the 64-byte key block always pads to the same single block.
  const block = new Uint32Array(16);
  block[8] = 0x80000000;
  block[15] = 96 * 8;
  const state = new Uint32Array(8);
  const hmac = (message: Uint32Array) => {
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

  const u = new Uint32Array(state);
  const result = new Uint32Array(state);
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
