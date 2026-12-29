/**
 * Makes a QR code: version 3 (29 x 29), error correction M, up to 42 bytes. That is all a household card
 * needs, so this stays small instead of pulling in a library.
 */
const SIZE = 29;
const DATA_WORDS = 44;
const ECC_WORDS = 26;

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorWords(data: number[]): number[] {
  let gen = [1];
  for (let i = 0; i < ECC_WORDS; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => {
      next[j] ^= g;
      next[j + 1] ^= mul(g, EXP[i]);
    });
    gen = next;
  }
  const rem = [...data, ...new Array<number>(ECC_WORDS).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rem[i];
    gen.forEach((g, j) => (rem[i + j] ^= mul(g, lead)));
  }
  return rem.slice(data.length);
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Lower is easier to scan: counts long runs, solid squares and overall imbalance. */
function penalty(m: boolean[][]): number {
  let score = 0;
  for (const flip of [false, true]) {
    for (let r = 0; r < SIZE; r++) {
      let run = 0;
      for (let c = 0; c < SIZE; c++) {
        const at = (i: number) => (flip ? m[i][r] : m[r][i]);
        run = c > 0 && at(c) === at(c - 1) ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      }
    }
  }
  let dark = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (m[r][c]) dark++;
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 20) / (SIZE * SIZE) - 10)) * 10;
}

/** Rows of dark (true) and light (false) squares. Plain ASCII text only. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(text, (ch) => ch.charCodeAt(0));
  if (bytes.length > 42 || bytes.some((b) => b > 126)) throw new Error('Text does not fit the QR code');

  const bits: number[] = [];
  const push = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, DATA_WORDS * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  for (let i = 0; data.length < DATA_WORDS; i++) data.push(i % 2 ? 0x11 : 0xec);
  const stream = [...data, ...errorWords(data)].flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >> (7 - i)) & 1));

  const base: (boolean | null)[][] = Array.from({ length: SIZE }, () => new Array<boolean | null>(SIZE).fill(null));
  const square = (top: number, left: number, half: number, dark: (d: number) => boolean) => {
    for (let r = -half; r <= half; r++) {
      for (let c = -half; c <= half; c++) {
        if (base[top + r]?.[left + c] !== undefined) base[top + r][left + c] = dark(Math.max(Math.abs(r), Math.abs(c)));
      }
    }
  };
  for (const [r, c] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]]) square(r, c, 4, (d) => d !== 2 && d !== 4);
  square(22, 22, 2, (d) => d !== 1);
  for (let i = 8; i < SIZE - 8; i++) base[6][i] = base[i][6] = i % 2 === 0;
  base[SIZE - 8][8] = true;

  const formatCells = (i: number): [number, number][] => [
    i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i],
    i < 8 ? [8, SIZE - 1 - i] : [SIZE - 15 + i, 8],
  ];
  for (let i = 0; i < 15; i++) formatCells(i).forEach(([r, c]) => (base[r][c] = false));

  let best: boolean[][] = [];
  let bestScore = Infinity;
  MASKS.forEach((mask, id) => {
    const m = base.map((row) => [...row]);
    let k = 0;
    for (let right = SIZE - 1; right > 0; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let v = 0; v < SIZE; v++) {
        const r = upward ? SIZE - 1 - v : v;
        for (const c of [right, right - 1]) if (m[r][c] === null) m[r][c] = (stream[k++] ?? 0) === 1 !== mask(r, c);
      }
    }
    // Format: level M is 00, then the mask number, then its check bits.
    let rem = id << 10;
    for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    const format = ((id << 10) | rem) ^ 0x5412;
    for (let i = 0; i < 15; i++) formatCells(i).forEach(([r, c]) => (m[r][c] = ((format >> i) & 1) === 1));
    m[SIZE - 8][8] = true;
    const full = m as boolean[][];
    const score = penalty(full);
    if (score < bestScore) {
      best = full;
      bestScore = score;
    }
  });
  return best;
}

/** For the printed card. */
export function qrSvg(text: string, size = 96): string {
  const path = qrMatrix(text)
    .flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : '')))
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${SIZE + 8} ${SIZE + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${SIZE + 8}v${SIZE + 8}H0z"/><path d="${path}"/></svg>`;
}

const PREFIX = 'SAHAAYA:';
/** The card carries a random household ID and nothing else: no name, phone number or Aadhaar digits. */
export const cardCode = (householdId: string) => PREFIX + householdId;
export const householdFromCode = (text: string) => (text.trim().toUpperCase().startsWith(PREFIX) ? text.trim().slice(PREFIX.length) : null);
