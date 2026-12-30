/**
 * Trains the assistant's language model: two softmax classifiers over words, word pairs and pieces of words.
 * One says what the message is for (25 kinds), the other which of the schemes it is about.
 *
 *   1. Build example messages from ml/chat/trainingPhrases.cjs and the scheme catalogue, some with typing slips.
 *   2. Hold back some phrases to choose the settings.
 *   3. Train on everything, then score on questions that are never trained on (ml/chat/*Questions.txt). Only
 *      finalQuestions.txt gives a fair figure: mistakes on the other two were used to improve the phrases.
 *
 * Run with: npm run train-chatbot
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const { SCHEMES_CATALOG } = require(path.join(root, '.build/data/schemesCatalog.js'));
const { clues, normalise } = require(path.join(root, '.build/engine/nlu/text.js'));
const P = require('./chat/trainingPhrases.cjs');
for (const [intent, lines] of Object.entries(require('./chat/morePhrases.cjs'))) P.PLAIN[intent] = [...new Set([...P.PLAIN[intent], ...lines])];

let seed = 20261230;
const rng = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (xs) => xs[Math.floor(rng() * xs.length)];
const shuffle = (xs) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
const isMl = (s) => /[\u0d00-\u0d7f]/.test(s);

const readTest = () =>
  ['testQuestions.txt', 'freshQuestions.txt', 'finalQuestions.txt'].map((f) => fs.readFileSync(path.join(__dirname, 'chat', f), 'utf8')).join('\n').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [intent, scheme, ...text] = l.split(' | ');
    return { intent, scheme: scheme === '-' ? 'none' : scheme, text: text.join(' | ') };
  });

/** One typing slip: a letter dropped, doubled or swapped. */
function slip(s) {
  const at = [...s].map((c, i) => (/[a-z]/.test(c) ? i : -1)).filter((i) => i > 0);
  if (at.length < 4) return s;
  const i = pick(at);
  const kind = rng();
  if (kind < 0.45) return s.slice(0, i) + s.slice(i + 1);
  if (kind < 0.7) return s.slice(0, i) + s[i] + s.slice(i);
  return s.slice(0, i - 1) + s[i] + s[i - 1] + s.slice(i + 1);
}

function examples() {
  const out = [];
  /** `line` is the phrase an example came from. A held-back phrase takes all its examples with it. */
  const add = (text, intent, scheme, line) => out.push({ text, intent, scheme, line });
  const ids = SCHEMES_CATALOG.map((s) => s.id);
  const names = Object.fromEntries(SCHEMES_CATALOG.map((s) => [s.id, [...P.NAMES[s.id], s.name, s.name.replace(/\s*\(.*\)/, ''), s.nameMl]]));

  for (const [intent, lines] of Object.entries(P.ABOUT_SCHEME)) {
    for (const line of lines) {
      if (!line.includes('{s}')) { for (let i = 0; i < 4; i++) add(i > 1 ? slip(line) : line, intent, 'none', line); continue; }
      for (const n of P.VAGUE_NAMES) if (isMl(line) === isMl(n) && rng() < 0.4) add(line.replace('{s}', n), intent, 'none', line);
      for (const id of ids) {
        const fits = names[id].filter((n) => !isMl(line) || isMl(n));
        for (let i = 0; i < 2; i++) { const t = line.replace('{s}', pick(fits)); add(rng() < 0.3 ? slip(t) : t, intent, id, line); }
      }
    }
  }
  // Every name at least once on its own.
  for (const id of ids) for (const n of names[id]) { add(n, 'scheme_info', id, `name:${n}`); add(slip(n), 'scheme_info', id, `name:${n}`); }
  for (const n of P.VAGUE_NAMES) if (/pension|പെൻഷൻ/.test(n)) for (let i = 0; i < 6; i++) add(n, 'scheme_info', 'none', `vague:${n}`);
  for (const [id, needs] of Object.entries(P.NEEDS)) {
    for (const need of needs) {
      const frames = isMl(need) ? P.NEED_FRAMES_ML : /\b(njan|enikku|sahayam|undo|illa|venam|aanu|vayassayi|pattilla|ente|poyi|veettil)\b/.test(need) ? P.NEED_FRAMES_MG : P.NEED_FRAMES;
      for (const f of frames) { const t = f.replace('{n}', need); add(rng() < 0.25 ? slip(t) : t, 'scheme_find', id, need); }
    }
  }
  for (const [intent, lines] of Object.entries(P.PLAIN)) {
    for (const line of lines) {
      if (line.includes('{s}')) for (const id of ids) add(line.replace('{s}', pick(names[id].filter((n) => !isMl(line) || isMl(n)))), intent, id, line);
      else for (let i = 0; i < 6; i++) add(i > 2 ? slip(line) : line, intent, 'none', line);
    }
  }
  return out;
}

function buildVocabulary(rows, size) {
  const df = new Map();
  for (const r of rows) for (const c of (r.clues ??= clues(r.text))) df.set(c, (df.get(c) ?? 0) + 1);
  const lines = new Map();
  for (const r of rows) for (const c of r.clues) { if (!lines.has(c)) lines.set(c, new Set()); if (lines.get(c).size < 3) lines.get(c).add(r.line); }
  // A clue is worth keeping if it is common in any one kind of message, or for any one scheme. Counting overall would keep mostly
  // scheme questions, which are the bulk of the examples, and drop words such as "hello".
  const total = {}, within = new Map();
  for (const r of rows) for (const group of [r.intent, r.scheme]) {
    total[group] = (total[group] ?? 0) + 1;
    for (const c of r.clues) { if (!within.has(c)) within.set(c, {}); const w = within.get(c); w[group] = (w[group] ?? 0) + 1; }
  }
  const worth = (c) => Math.max(...Object.entries(within.get(c)).map(([i, n]) => n / total[i]));
  const keep = [...df].filter(([c, n]) => n >= 2 && (c[0] !== 'c' || lines.get(c).size >= 2)).map(([c, n]) => [c, n, worth(c)])
    .sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1)).slice(0, size);
  return { words: keep.map(([c]) => c), idf: keep.map(([, n]) => Math.log(1 + rows.length / n)) };
}

function vectors(rows, vocab) {
  const index = new Map(vocab.words.map((c, i) => [c, i]));
  return rows.map((r) => {
    const f = (r.clues ??= clues(r.text)).map((c) => index.get(c)).filter((i) => i !== undefined);
    const len = Math.sqrt(f.reduce((s, i) => s + vocab.idf[i] ** 2, 0)) || 1;
    return { i: f, v: f.map((i) => vocab.idf[i] / len) };
  });
}

/** Softmax regression by stochastic gradient descent. Rare kinds of message count for more, so none is ignored. */
function train(X, y, k, V, { epochs, rate, decay }) {
  const W = new Float32Array(V * k);
  const b = new Float64Array(k);
  const count = new Array(k).fill(0);
  y.forEach((c) => count[c]++);
  const weight = count.map((n) => Math.min(6, Math.sqrt(y.length / k / Math.max(1, n))));
  const order = X.map((_, i) => i);
  const z = new Float64Array(k);
  for (let e = 0; e < epochs; e++) {
    shuffle(order);
    const lr = rate / (1 + e * 0.25);
    for (const n of order) {
      const { i: f, v } = X[n];
      for (let c = 0; c < k; c++) { let s = b[c]; for (let j = 0; j < f.length; j++) s += W[f[j] * k + c] * v[j]; z[c] = s; }
      const top = Math.max(...z);
      let sum = 0;
      for (let c = 0; c < k; c++) sum += z[c] = Math.exp(z[c] - top);
      for (let c = 0; c < k; c++) {
        const g = (z[c] / sum - (c === y[n] ? 1 : 0)) * weight[y[n]] * lr;
        b[c] -= g * 0.1;
        for (let j = 0; j < f.length; j++) { const at = f[j] * k + c; W[at] -= g * v[j] + lr * decay * W[at]; }
      }
    }
  }
  return { W, b: [...b] };
}

function predict({ W, b }, k, { i: f, v }) {
  const z = b.slice();
  for (let j = 0; j < f.length; j++) for (let c = 0; c < k; c++) z[c] += W[f[j] * k + c] * v[j];
  return z.indexOf(Math.max(...z));
}

function fit(rows, opt) {
  const vocab = buildVocabulary(rows, opt.size);
  const X = vectors(rows, vocab);
  const intents = [...new Set(rows.map((r) => r.intent))].sort();
  const schemes = ['none', ...SCHEMES_CATALOG.map((s) => s.id)];
  const V = vocab.words.length;
  return {
    vocab, intents, schemes,
    intent: train(X, rows.map((r) => intents.indexOf(r.intent)), intents.length, V, opt),
    scheme: train(X, rows.map((r) => schemes.indexOf(r.scheme)), schemes.length, V, opt),
  };
}
function accuracy(m, rows) {
  const X = vectors(rows, m.vocab);
  let a = 0, s = 0;
  rows.forEach((r, n) => { a += m.intents[predict(m.intent, m.intents.length, X[n])] === r.intent; s += m.schemes[predict(m.scheme, m.schemes.length, X[n])] === r.scheme; });
  return { intent: a / rows.length, scheme: s / rows.length };
}

const test = readTest();
// A template and a scheme name can happen to make a test question. Those are left out of training.
const asked = new Set(test.map((t) => normalise(t.text)));
const all = examples();
const rows = all.filter((r) => !asked.has(normalise(r.text)));
console.log(`${all.length - rows.length} examples left out because they match a test question`);

const lines = shuffle([...new Set(rows.map((r) => r.line))]);
const held = new Set(lines.slice(0, Math.round(lines.length * 0.15)));
const fitRows = rows.filter((r) => !held.has(r.line));
const tune = rows.filter((r) => held.has(r.line));
console.log(`${rows.length} examples from ${lines.length} phrases; ${held.size} phrases held back for choosing settings`);
let best;
for (const size of [4000, 6000]) for (const rate of [0.5, 2]) for (const epochs of [5, 10]) {
  const opt = { size, rate, decay: 1e-6, epochs };
  const a = accuracy(fit(fitRows, opt), tune);
  console.log(JSON.stringify(opt), 'purpose', a.intent.toFixed(3), 'scheme', a.scheme.toFixed(3));
  const total = a.intent + a.scheme;
  if (!best || total > best.total + 0.004) best = { total, opt, a };
}
const m = fit(rows, best.opt);

const pack = ({ W, b }, labels) => {
  const top = W.reduce((x, w) => Math.max(x, Math.abs(w)), 0);
  return { labels, scale: top / 127, bias: b.map((x) => +x.toFixed(4)), weights: Buffer.from(Int8Array.from(W, (w) => Math.round((w / top) * 127)).buffer).toString('base64') };
};
fs.writeFileSync(path.join(root, 'src/engine/nlu/chatModel.json'), JSON.stringify({
  name: 'Sahaaya chat model v1', trainedAt: new Date().toISOString().slice(0, 10),
  vocabulary: m.vocab.words, idf: m.vocab.idf.map((x) => +x.toFixed(3)),
  intent: pack(m.intent, m.intents), scheme: pack(m.scheme, m.schemes),
  metrics: { phrases: lines.length, examples: rows.length, tuningPurpose: +best.a.intent.toFixed(3), tuningScheme: +best.a.scheme.toFixed(3) },
}));
console.log('chosen', JSON.stringify(best.opt), 'clues', m.vocab.words.length);
