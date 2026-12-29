/**
 * Makes the sheets that people outside the team use to check the app's content. They are built from the
 * app's own data, so they always match it. Run with: npm run review-sheets
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const { SCHEMES_CATALOG, DEFAULT_RULES } = require(path.join(root, '.build/data/schemesCatalog.js'));
const { IMMUNIZATION_SCHEDULE, ANC_VISITS, ESCALATION } = require(path.join(root, '.build/engine/careSchedule.js'));
const { docLabel } = require(path.join(root, '.build/engine/documents.js'));
const { describeCondition } = require(path.join(root, '.build/engine/fields.js'));
const out = path.join(root, 'docs/review');
fs.mkdirSync(out, { recursive: true });

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (title, intro, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
@page{size:A4;margin:14mm}body{font:11pt/1.45 "Segoe UI","Nirmala UI","Noto Sans Malayalam",system-ui,sans-serif;color:#15211F;max-width:900px;margin:24px auto;padding:0 16px}
h1{font-size:18pt;margin:0 0 4pt}h2{font-size:13pt;margin:18pt 0 6pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #9aa8a5;padding:5pt 6pt;text-align:left;vertical-align:top}th{background:#eef3f2}
tr,.keep{break-inside:avoid}.blank{min-width:110pt}.sign{margin-top:20pt;line-height:2.4}small{color:#4a5957}
</style></head><body><h1>${title}</h1>${intro}${body}</body></html>`;
const signature = '<p class="sign">Name and post: ______________________________________<br>Signature: _________________________ Date: ______________</p>';

// ---------- Schemes ----------
const conds = (list, not) => (list ?? []).map((c) => `<li>${esc(describeCondition(c, 'en', not))}</li>`).join('');
const schemes = SCHEMES_CATALOG.map((s, i) => {
  const r = DEFAULT_RULES.find((x) => x.schemeId === s.id);
  return `<div class="keep"><h2>${i + 1}. ${esc(s.name)}</h2><table>
<tr><th style="width:22%">Benefit</th><td>${esc(s.benefit)}</td><td class="blank"></td></tr>
<tr><th>Status</th><td>${{ open: 'Open', on_hold: 'On hold', not_in_state: 'Not started in Kerala' }[s.availability]}${s.statusNote ? `. ${esc(s.statusNote)}` : ''}</td><td></td></tr>
<tr><th>Who qualifies</th><td><ul>${conds(r.all)}${r.any ? `<li>And at least one of:<ul>${conds(r.any)}</ul></li>` : ''}${conds(r.none, true)}</ul></td><td></td></tr>
<tr><th>Documents</th><td>${esc(r.docs.map((d) => docLabel(d, 'en')).join(', '))}</td><td></td></tr>
<tr><th>Where to apply</th><td>${esc(s.whereToApply)}</td><td></td></tr></table></div>`;
}).join('');
fs.writeFileSync(path.join(out, 'schemes.html'), page('Scheme facts to confirm', '<p>For the panchayat office or Akshaya centre. Write any correction in the empty column. Tick the row if it is right.</p><p>Please answer these too: What is the yearly income limit, in rupees, for each pension? Can one person draw two pensions? Is LIFE Mission still taking applications? Has Ayushman Vay Vandana started in Kerala? When will Sthree Suraksha reopen? Must a family be below the poverty line for Aswasakiranam?</p>', schemes + signature));

// ---------- Vaccines ----------
const age = (a) => (a.months ? `${a.months} months` : a.weeks ? `${a.weeks} weeks` : 'At birth');
const limit = (d) => (d < 60 ? `${d} ${d === 1 ? 'day' : 'days'}` : `${Math.round(d / 365)} ${Math.round(d / 365) === 1 ? 'year' : 'years'}`);
const doses = IMMUNIZATION_SCHEDULE.map((d) => {
  const before = IMMUNIZATION_SCHEDULE.find((x) => x.id === d.after);
  return `<tr><td>${esc(d.name)}</td><td>${age(d.at)}</td><td>${limit(d.maxAgeDays)}</td><td>${before ? `${d.minGapDays} days after ${esc(before.name)}` : ''}</td><td class="blank"></td></tr>`;
}).join('');
fs.writeFileSync(path.join(out, 'vaccines.html'), page('Vaccine and check-up dates to confirm', '<p>For a medical officer or public health nurse at the PHC. The app reminds families from this table and never replaces their judgement. The gaps between doses are the team’s reading of the schedule and need the closest look.</p>',
  `<table><tr><th>Dose</th><th>Due at</th><th>Not after age</th><th>Gap</th><th>Correction</th></tr>${doses}</table>
<h2>Antenatal check-ups</h2><table><tr><th>Visit</th><th>Week of pregnancy</th><th>Correction</th></tr>${ANC_VISITS.map((v) => `<tr><td>${v.visitNo}</td><td>${v.week}</td><td class="blank"></td></tr>`).join('')}</table>
<h2>Who is told, and when</h2><p>Family: ${ESCALATION.remindBeforeDays} days before. ASHA worker: ${ESCALATION.ashaAfterDays} days late. Health Inspector: ${ESCALATION.inspectorAfterDays} days late. Is this right for every vaccine?</p>
<h2>Questions</h2><p>Is Japanese encephalitis vaccine given in this district? ____________<br>What should the app say when a child is past the age limit? ____________</p>${signature}`));

// ---------- Malayalam ----------
const files = [];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((f) => (f.isDirectory() ? walk(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) && files.push(path.join(dir, f.name))));
walk(path.join(root, 'src'));
const ml = /[\u0D00-\u0D7F]/;
const textOf = (n) => {
  if (ts.isStringLiteralLike(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => `[…]${s.literal.text}`).join('');
  return null;
};
const found = new Map();
const add = (en, mal, file) => {
  if (en && mal && ml.test(mal) && !ml.test(en)) found.set(`${en}\u0000${mal}`, { en, ml: mal, file });
};
for (const file of [...files, path.join(root, 'App.tsx')]) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const name = path.basename(file).replace(/\.tsx?$/, '');
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.arguments.length >= 2) {
      const texts = n.arguments.map(textOf);
      for (let i = 0; i + 1 < texts.length; i++) add(texts[i], texts[i + 1], name);
    }
    if (ts.isArrayLiteralExpression(n) && n.elements.length === 2) add(textOf(n.elements[0]), textOf(n.elements[1]), name);
    if (ts.isObjectLiteralExpression(n)) {
      const props = new Map(n.properties.filter(ts.isPropertyAssignment).map((p) => [p.name.getText(source), textOf(p.initializer)]));
      for (const [key, value] of props) {
        if (key === 'en') add(value, props.get('ml'), name);
        add(value, props.get(`${key}Ml`), name);
        if (key.endsWith('En')) add(value, props.get(`${key.slice(0, -2)}Ml`), name);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
}
const safety = (x) => /108|14416|emergency|medicine|eligible or give/i.test(x.en) || x.file === 'chatbotEngine';
const all = [...found.values()].sort((a, b) => safety(b) - safety(a) || a.file.localeCompare(b.file));
const row = (x) => `<tr><td>${esc(x.en)}</td><td>${esc(x.ml)}</td><td class="blank"></td></tr>`;
const table = (rows) => `<table><tr><th style="width:36%">English</th><th style="width:36%">Malayalam in the app</th><th>Better Malayalam</th></tr>${rows.map(row).join('')}</table>`;
fs.writeFileSync(path.join(out, 'malayalam.html'), page('Malayalam to check', `<p>For a native speaker. ${all.length} phrases. Leave the last column empty if the phrase is right and sounds natural to a villager. “[…]” stands for a name, date or number.</p>`,
  `<h2>Safety and assistant replies: check these first</h2>${table(all.filter(safety))}<h2>Everything else</h2>${table(all.filter((x) => !safety(x)))}`));
const csv = (s) => `"${s.replace(/"/g, '""')}"`;
fs.writeFileSync(path.join(out, 'malayalam.csv'), `\uFEFFWhere,English,Malayalam in the app,Better Malayalam\r\n${all.map((x) => [x.file, x.en, x.ml, ''].map(csv).join(',')).join('\r\n')}\r\n`);

// ---------- ASHA trial ----------
const tasks = [
  ['Sign in with the temporary password and choose your own.', 'Under 3 minutes, without help'],
  ['Find out which family to visit first today, and why.', 'Names the first household on Today'],
  ['Register this family: Test Devi, born 10/02/1955, widow, pink ration card, below poverty line. You did not ask about income tax.', 'Saves it, with tax left as “Not asked”'],
  ['Tell the family which schemes they can apply for and what papers are missing.', 'Reads from the household page'],
  ['Record that a child had a vaccine today.', 'The dose moves off the due list'],
  ['Turn the phone offline and record a visit.', 'Understands it is saved on the phone'],
  ['Change to Malayalam and do any task again.', 'Notes words that sound wrong'],
];
fs.writeFileSync(path.join(out, 'asha-trial.html'), page('Trying the app with an ASHA worker', '<p>One sheet per person, about 30 minutes. Use invented families only. Read each task aloud, then stay quiet and watch. If she is stuck for a minute, help, and write down where.</p>',
  `<table><tr><th style="width:38%">Task</th><th>Good result</th><th>Time</th><th>Helped?</th><th class="blank">What happened</th></tr>${tasks.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td></td><td></td><td></td></tr>`).join('')}</table>
<h2>Ask at the end</h2><p>What would save you the most time? ______________________________________________<br>What would you never use? ______________________________________________<br>Would you trust the scheme results? Why? ______________________________________________</p><p>Phone model and Android version: __________________________ Participant number (no name): ________</p>`));
console.log(`Review sheets written to docs/review (${all.length} Malayalam phrases, ${SCHEMES_CATALOG.length} schemes, ${IMMUNIZATION_SCHEDULE.length} doses).`);
