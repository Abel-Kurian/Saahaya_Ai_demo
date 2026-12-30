/** Scores the assistant's language model on the held-out questions. Run by `npm run train-chatbot`.
 *  Another file: node ml/scoreChatbot.cjs freshQuestions.txt   Show mistakes: --misses */
const fs = require('node:fs');
const path = require('node:path');
const { understand } = require('../.build/engine/nlu/understand.js');
const file = process.argv.find((a) => a.endsWith('.txt')) ?? 'testQuestions.txt';
const rows = fs.readFileSync(path.join(__dirname, 'chat', file), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => {
  const [intent, scheme, text] = l.split(' | ');
  return { intent, scheme: scheme === '-' ? 'none' : scheme, text };
});
let right = 0, top3 = 0, schemeRight = 0, named = 0;
const kinds = {};
for (const r of rows) {
  const u = understand(r.text);
  const ok = u.intents[0].label === r.intent;
  right += ok;
  top3 += u.intents.slice(0, 3).some((g) => g.label === r.intent);
  if (r.scheme !== 'none') { named++; schemeRight += u.schemes[0].label === r.scheme; }
  const k = (kinds[r.intent] ??= [0, 0]); k[0] += ok; k[1]++;
  if (process.argv.includes('--misses') && (!ok || u.schemes[0].label !== r.scheme)) console.log(`${r.text}  | want ${r.intent}/${r.scheme} | ${u.intents.slice(0, 2).map((g) => g.label + ' ' + g.p.toFixed(2)).join(', ')} | ${u.schemes[0].label} ${u.schemes[0].p.toFixed(2)} | known ${u.known.toFixed(2)}`);
}
console.log(`${file}: ${rows.length} questions never used in training`);
console.log(`Purpose right: ${(100 * right / rows.length).toFixed(1)}%   in the top three: ${(100 * top3 / rows.length).toFixed(1)}%`);
console.log(`Scheme right, when there is one: ${(100 * schemeRight / named).toFixed(1)}% of ${named}`);
console.log(Object.entries(kinds).map(([k, [a, n]]) => `${k} ${a}/${n}`).join(', '));
