const assert = require('node:assert/strict');
const test = require('node:test');
const B = '../.build/';
const { DEFAULT_RULES, SCHEMES_CATALOG } = require(B + 'data/schemesCatalog.js');
const { certificateSamples, DEMO_PROFILES } = require(B + 'data/seedData.js');
const eng = require(B + 'engine/eligibilityEngine.js');
const care = require(B + 'engine/careSchedule.js');
const { DOC, documentState } = require(B + 'engine/documents.js');
const { parseCertificate, certificateWarnings, namesMatch } = require(B + 'engine/certificateParser.js');
const { generateChatbotReply, grievanceCategory } = require(B + 'engine/chatbotEngine.js');
const { getHybridModelMetadata } = require(B + 'engine/mlRanker.js');
const { scopeData, can } = require(B + 'engine/permissions.js');
const { buildVisitPlan, allMatches } = require(B + 'engine/worklist.js');
const { buildReport } = require(B + 'engine/analytics.js');
const { createInitialData, refreshReminders } = require(B + 'store/appData.js');
const act = require(B + 'store/actions.js');
const { addDays, addMonths, ageInYears, daysBetween } = require(B + 'utils/dates.js');

const TODAY = '2026-12-29';
const ASHA = { role: 'ASHA', ...DEMO_PROFILES.asha };
const ADMIN = { role: 'ADMIN', ...DEMO_PROFILES.admin };
const HI = { role: 'HI', ...DEMO_PROFILES.inspector };
const CITIZEN = { role: 'CITIZEN', ...DEMO_PROFILES.citizen };
const start = (session = ASHA) => ({ ...createInitialData(TODAY), session });
const person = (d, id) => d.members.find((m) => m.id === id);
const home = (d, m) => d.households.find((h) => h.id === m.householdId);

function check(d, m, h = home(d, m)) {
  const householdMembers = [m, ...d.members.filter((x) => x.householdId === h.id && x.id !== m.id)];
  const list = eng.evaluateMemberAllSchemes(m, h, d.schemes, d.rules, { today: TODAY, householdMembers });
  return Object.fromEntries(list.map((r) => [r.scheme.id, r]));
}
const outcome = (d, id, scheme, patch = {}, hh = {}) => {
  const m = { ...person(d, id), ...patch };
  return check(d, m, { ...home(d, m), ...hh })[scheme].outcome;
};

// ---------- Rules ----------
test('every one of the 29 schemes has a rule in force', () => {
  assert.equal(SCHEMES_CATALOG.length, 29);
  for (const s of SCHEMES_CATALOG) assert.ok(eng.activeRuleFor(s.id, DEFAULT_RULES, TODAY), s.id);
});

test('hand-checked results for the demo families', () => {
  const d = start();
  const eligible = (id) => Object.values(check(d, person(d, id))).filter((r) => r.outcome === 'eligible').map((r) => r.scheme.id).sort();
  assert.deepEqual(eligible('mem_001'), ['agri_pension', 'ignoaps', 'kasp_pmjay', 'life_mission', 'pm_ujjwala', 'pmsby', 'sc_house_repair', 'sc_land_purchase', 'widow_pension']);
  assert.deepEqual(eligible('mem_002'), ['atal_pension', 'jsy', 'kasp_pmjay', 'life_mission', 'pm_ujjwala', 'pmjjby', 'pmmvy', 'pmsby', 'sc_farm_land', 'sc_house_repair', 'sc_land_purchase', 'sc_self_employment']);
  assert.deepEqual(eligible('mem_003'), ['kasp_pmjay', 'pm_kisan', 'pmjjby', 'pmsby']);
  assert.deepEqual(eligible('mem_004'), ['kasp_pmjay', 'sukanya_samriddhi', 'uip']);
  assert.deepEqual(eligible('mem_005'), ['atal_pension', 'egrantz', 'kasp_pmjay', 'pmjjby', 'pmsby']);
  assert.deepEqual(eligible('mem_006'), ['aswasakiranam', 'ayushman_vay_vandana', 'disability_pension', 'ignoaps', 'vayomithram']);
  assert.deepEqual(eligible('mem_007'), ['pmsby', 'unmarried_women_pension']);
});

test('SC department schemes follow the limits on the official pages', () => {
  const d = start();
  const on = (id, scheme, member = {}, house = {}) => {
    const p = { ...person(d, id), ...member };
    return check({ ...d, households: d.households.map((x) => (x.id === p.householdId ? { ...x, ...house } : x)) }, p)[scheme].outcome;
  };
  const plot = { landCents: 2, houseType: 'kacha' };
  assert.equal(on('mem_002', 'kr_narayanan_housing', {}, plot), 'eligible');
  assert.equal(on('mem_002', 'kr_narayanan_housing', {}, { ...plot, landCents: 1 }), 'not_eligible');
  assert.equal(on('mem_002', 'kr_narayanan_housing', {}, { ...plot, houseType: 'pucca' }), 'not_eligible');
  assert.equal(on('mem_002', 'kr_narayanan_housing', { maritalStatus: 'unmarried' }, plot), 'not_eligible');
  assert.equal(on('mem_002', 'kr_narayanan_housing', { maritalStatus: 'unmarried', dob: '1970-01-01' }, plot), 'eligible');
  assert.equal(on('mem_002', 'kr_narayanan_housing', { dob: '1950-01-01' }, plot), 'not_eligible');
  assert.equal(on('mem_002', 'sc_land_purchase', {}, { landCents: 1 }), 'not_eligible');
  assert.equal(on('mem_002', 'sc_farm_land', {}, { landCents: 11 }), 'not_eligible');
  assert.equal(on('mem_002', 'sc_marriage'), 'not_eligible');
  assert.equal(on('mem_002', 'sc_marriage', { maritalStatus: 'unmarried' }), 'eligible');
  assert.equal(on('mem_002', 'sc_study_room', { isStudying: true, educationLevel: 'school', dob: '2014-01-01' }), 'eligible');
  assert.equal(on('mem_002', 'sc_study_room', { isStudying: true, educationLevel: 'degree' }), 'not_eligible');
  for (const id of ['kr_narayanan_housing', 'sc_land_purchase', 'sc_house_repair', 'sc_self_employment', 'sc_farm_land']) assert.equal(on('mem_002', id, { casteCategory: 'OBC' }, plot), 'not_eligible', id);
  assert.equal(on('mem_002', 'atal_pension', { isTaxPayer: true }), 'not_eligible');
  assert.equal(on('mem_002', 'atal_pension', { isTaxPayer: undefined }), 'missing_info');
});

test('a device with saved records gets newly added schemes and keeps its edited rules', () => {
  const { addNewSchemes } = require('../.build/store/appData');
  const d = start();
  const edited = { ...d.rules[0], version: 99 };
  const old = { ...d, schemes: d.schemes.slice(0, 19), rules: [edited, ...d.rules.slice(1, 19)] };
  const now = addNewSchemes(old);
  assert.equal(now.schemes.length, d.schemes.length);
  assert.equal(now.rules.length, d.rules.length);
  assert.equal(now.rules[0], edited);
  assert.equal(addNewSchemes(now), now);
  const widow = d.rules.find((r) => r.schemeId === 'widow_pension');
  const before = { ...widow, version: 4 };
  const others = d.rules.filter((r) => r !== widow);
  assert.deepEqual(addNewSchemes({ ...d, rules: [before, ...others] }).rules.filter((r) => r.schemeId === 'widow_pension'), [widow]);
  const published = { ...d, rules: [before, { ...widow, version: 5, urgency: 1 }, ...others] };
  assert.equal(addNewSchemes(published), published);
});

test('widow pension is for women only', () => {
  const d = start();
  assert.equal(outcome(d, 'mem_001', 'widow_pension'), 'eligible');
  assert.equal(outcome(d, 'mem_001', 'widow_pension', { gender: 'male' }), 'not_eligible');
});

test('pensions need a family income of ₹1 lakh or less', () => {
  const d = start();
  const at = (scheme, value) => check({ ...d, households: d.households.map((h) => ({ ...h, incomeUpTo1Lakh: value })) }, { ...person(d, 'mem_001'), disabilityPct: 50 })[scheme].outcome;
  for (const id of ['ignoaps', 'agri_pension', 'widow_pension', 'disability_pension']) assert.deepEqual([at(id, true), at(id, false), at(id, undefined)], ['eligible', 'not_eligible', 'missing_info'], id);
  const scan = (annualIncome) => act.applyCertificate(d, TODAY, 'mem_001', { docType: DOC.income, annualIncome }).households.find((h) => h.id === 'hh_001').incomeUpTo1Lakh;
  assert.deepEqual([scan(100000), scan(100001), scan(undefined)], [true, false, true]);
});

test('a widow with a disability may have a second pension, and others may not', () => {
  const d = start();
  const widow = (over) => outcome(d, 'mem_001', 'widow_pension', over);
  assert.equal(widow({ onOtherPension: true }), 'not_eligible');
  assert.equal(widow({ onOtherPension: undefined }), 'missing_info');
  assert.equal(widow({ onOtherPension: true, disabilityPct: 40 }), 'eligible');
  assert.equal(widow({ onOtherPension: true, disabilityPct: 39 }), 'not_eligible');
  assert.equal(check(d, person(d, 'mem_006')).widow_pension, undefined);
});

test('an unanswered exclusion question gives "missing", never "eligible"', () => {
  const d = start();
  const r = check(d, { ...person(d, 'mem_001'), isTaxPayer: undefined }).ignoaps;
  assert.equal(r.outcome, 'missing_info');
  assert.deepEqual(r.missingFields, ['member.isTaxPayer']);
});

test('age limits hold on the birthday itself', () => {
  const d = start();
  assert.equal(outcome(d, 'mem_001', 'ignoaps', { dob: addMonths(TODAY, -720) }), 'eligible');
  assert.equal(outcome(d, 'mem_001', 'ignoaps', { dob: addDays(addMonths(TODAY, -720), 1) }), 'not_eligible');
  assert.equal(outcome(d, 'mem_004', 'sukanya_samriddhi', { dob: addMonths(TODAY, -120) }), 'not_eligible');
});

test('maternity benefit: first child yes, second child depends on the baby, third no', () => {
  const d = start();
  assert.equal(outcome(d, 'mem_002', 'pmmvy', { livingChildrenCount: 0 }), 'eligible');
  assert.equal(outcome(d, 'mem_002', 'pmmvy', { livingChildrenCount: 1 }), 'missing_info');
  assert.equal(outcome(d, 'mem_002', 'pmmvy', { livingChildrenCount: 2 }), 'not_eligible');
});

test('post-matric scholarship is not offered to a primary school child', () => {
  const d = start();
  assert.equal(outcome(d, 'mem_005', 'egrantz', { dob: '2018-05-01', educationLevel: 'school' }), 'not_eligible');
  assert.equal(outcome(d, 'mem_005', 'egrantz', { educationLevel: undefined }), 'missing_info');
});

test('a government employee anywhere in the household rules out LIFE Mission', () => {
  const d = start();
  d.members = d.members.map((m) => (m.id === 'mem_002' ? { ...m, occupation: 'govt_employee' } : m));
  assert.equal(check(d, person(d, 'mem_001')).life_mission.outcome, 'not_eligible');
});

test('household schemes are counted once per household', () => {
  const d = scopeData(start(), ASHA);
  const life = allMatches(d, TODAY).filter((m) => m.household.id === 'hh_001' && m.result.scheme.id === 'life_mission');
  assert.equal(life.length, 1);
});

test('schemes that are on hold are listed last and cannot be applied for', () => {
  const d = start();
  const sindhu = person(d, 'mem_008');
  const list = Object.values(check(d, sindhu));
  const at = list.findIndex((r) => r.scheme.id === 'sthree_suraksha');
  assert.equal(list[at].outcome, 'eligible');
  assert.ok(list.slice(0, at).every((r) => r.outcome !== 'not_eligible'));
  const after = act.startApplication(d, TODAY, sindhu, list[at].scheme);
  assert.equal(after.applications.length, d.applications.length);
});

// ---------- Documents ----------
test('a held document counts wherever a scheme asks for it, and an expired one does not', () => {
  const d = start();
  const r = check(d, person(d, 'mem_001'));
  assert.ok(r.pm_ujjwala.docsHeld.includes(DOC.ration));
  assert.ok(r.ignoaps.docsExpired.includes(DOC.income));
  assert.ok(!r.ignoaps.docsHeld.includes(DOC.income));
  assert.equal(documentState(DOC.mcpOrBirth, [{ type: DOC.birth, source: 'seen', addedOn: TODAY }], TODAY), 'held');
});

test('certificate reading: fields, expiry, wrong person, unknown text', () => {
  const d = start();
  const s = Object.fromEntries(certificateSamples(TODAY).map((x) => [x.id, parseCertificate(x.text)]));
  assert.equal(s.ration.rationCardType, 'AAY');
  assert.equal(s.income.annualIncome, 28000);
  assert.equal(s.income.incomeBand, 'LOW');
  assert.equal(s.disability.disabilityPct, 75);
  assert.equal(s.disability.aadhaarLast4, '6510');
  assert.deepEqual(certificateWarnings(s.income, person(d, 'mem_001'), TODAY), []);
  assert.deepEqual(certificateWarnings(s.income, person(d, 'mem_003'), TODAY), ['name']);
  assert.deepEqual(certificateWarnings(s.income_old, person(d, 'mem_009'), TODAY), ['expired']);
  assert.deepEqual(parseCertificate('shopping list'), { docType: undefined });
  assert.equal(parseCertificate('Aadhaar 1234 5678 9012').aadhaarLast4, undefined);
  assert.ok(!namesMatch('RAJAN K', 'Lakshmi Amma'));
});

test('a low-income certificate does not remove BPL status', () => {
  const d = start();
  const parsed = parseCertificate(certificateSamples(TODAY).find((x) => x.id === 'income').text);
  const after = act.applyCertificate(d, TODAY, 'mem_001', parsed);
  assert.equal(after.households.find((h) => h.id === 'hh_001').incomeBand, 'BPL');
  assert.ok(check(after, person(after, 'mem_001')).ignoaps.docsHeld.includes(DOC.income));
});

// ---------- Care ----------
test('escalation follows the published timings to the day', () => {
  const at = (offset) => care.statusFor(TODAY, addDays(TODAY, offset));
  assert.equal(at(-8).status, 'Scheduled');
  assert.deepEqual([at(-7).status, at(-7).level], ['Due', 1]);
  assert.deepEqual([at(2).status, at(2).level], ['Due', 1]);
  assert.deepEqual([at(3).status, at(3).level], ['Overdue', 2]);
  assert.deepEqual([at(6).status, at(6).level], ['Overdue', 2]);
  assert.deepEqual([at(7).status, at(7).level], ['Escalated', 3]);
});

test('vaccine dates come from birth date, earlier doses and upper age limits', () => {
  const base = { ...person(start(), 'mem_004'), dob: '2026-06-01', doses: [] };
  const on = (doses, today) => Object.fromEntries(care.vaccineEvents({ ...base, doses }, today).map((e) => [e.id.split(':')[2], e]));
  const none = on([], '2026-07-13');
  assert.equal(none['OPV-1'].dueDate, '2026-07-13');
  assert.equal(none['OPV-2'].waitingFor, 'OPV 1');
  assert.equal(none['HEPB-0'].status, 'Closed');
  assert.equal(none['MR-1'].dueDate, '2027-03-01');
  // OPV 1 given three weeks late pushes OPV 2 to four weeks after it.
  assert.equal(on([{ doseId: 'OPV-1', givenOn: '2026-08-03' }], '2026-08-04')['OPV-2'].dueDate, '2026-08-31');
  // Pentavalent is not started after the first birthday; it must stop chasing the family.
  assert.equal(on([], '2027-07-01')['PENTA-1'].status, 'Closed');
  assert.equal(care.vaccineEvents({ ...base, dob: '1990-01-01' }, TODAY).length, 0);
});

test('antenatal check-ups count back from the due date and a later visit settles earlier ones', () => {
  const m = { ...person(start(), 'mem_002'), edd: addDays(TODAY, 280), ancVisits: [] };
  const e = care.ancEvents(m, TODAY);
  assert.deepEqual(e.map((x) => daysBetween(TODAY, x.dueDate)), [84, 140, 196, 252]);
  const later = care.ancEvents({ ...m, ancVisits: [{ visitNo: 2, doneOn: TODAY }] }, addDays(TODAY, 145));
  assert.deepEqual(later.map((x) => x.status), ['Closed', 'Given', 'Scheduled', 'Scheduled']);
});

test('reminders are sent once, follow consent, and close when the dose is given', () => {
  let d = start();
  assert.deepEqual(refreshReminders(d, TODAY).reminders, d.reminders);
  const omana = d.reminders.filter((r) => r.householdId === 'hh_006' && r.level === 1);
  assert.ok(omana.length > 0 && omana.every((r) => r.channel === 'Printed card'));
  assert.ok(d.reminders.every((r) => r.sentOn <= TODAY));

  const mr = care.vaccineEvents(person(d, 'mem_004'), TODAY).find((e) => e.id.endsWith(':MR-1'));
  assert.equal(mr.status, 'Overdue');
  assert.deepEqual(d.reminders.filter((r) => r.eventId === mr.id).map((r) => r.level).sort(), [1, 2]);
  const week = refreshReminders(d, addDays(TODAY, 2));
  assert.deepEqual(week.reminders.filter((r) => r.eventId === mr.id).map((r) => r.level).sort(), [1, 2, 3]);

  d = act.completeCare(d, TODAY, mr);
  assert.ok(d.reminders.filter((r) => r.eventId === mr.id).every((r) => r.status === 'Closed'));
  d = act.undoCare(d, TODAY, { ...mr, status: 'Given' });
  assert.equal(care.vaccineEvents(person(d, 'mem_004'), TODAY).find((e) => e.id === mr.id).status, 'Overdue');
});

test('recording a birth ends the pregnancy and starts the baby’s schedule', () => {
  const d = act.recordBirth(start(), TODAY, 'mem_002', { name: 'Baby', dob: TODAY, gender: 'female' });
  assert.equal(person(d, 'mem_002').isPregnant, false);
  assert.equal(person(d, 'mem_002').livingChildrenCount, 1);
  const baby = d.members[d.members.length - 1];
  assert.equal(care.vaccineEvents(baby, TODAY).find((e) => e.id.endsWith(':BCG')).status, 'Due');
});

// ---------- Applications ----------
test('an application walks the five stages, can be undone, and sets a renewal when paid', () => {
  let d = start();
  const suhara = person(d, 'mem_007');
  const scheme = d.schemes.find((s) => s.id === 'unmarried_women_pension');
  d = act.startApplication(d, TODAY, suhara, scheme);
  assert.equal(act.startApplication(d, TODAY, suhara, scheme).applications.length, d.applications.length);
  const id = d.applications[0].id;
  for (const s of ['applied', 'verified', 'sanctioned', 'paid']) {
    d = act.moveApplication(d, TODAY, id, 1);
    assert.equal(d.applications.find((a) => a.id === id).status, s);
  }
  assert.equal(d.applications.find((a) => a.id === id).renewOn, '2027-12-29');
  d = act.moveApplication(d, TODAY, id, -1);
  assert.equal(d.applications.find((a) => a.id === id).status, 'sanctioned');
  assert.equal(d.applications.find((a) => a.id === id).renewOn, undefined);
});

// ---------- Access ----------
test('each role sees only what it should', () => {
  const all = start();
  assert.ok(scopeData(all, ASHA).households.every((h) => h.ward === 'Ward 4'));
  const c = scopeData(all, CITIZEN);
  assert.deepEqual(c.households.map((h) => h.id), ['hh_002']);
  for (const rows of [c.members, c.applications, c.reminders, c.grievances, c.chronicFollowUps]) assert.ok(rows.every((r) => r.householdId === 'hh_002'));
  assert.equal(can('ADMIN', 'household.view'), false);
  assert.equal(can('CITIZEN', 'application.update'), false);
});

test('actions refuse a role without permission and leave the data untouched', () => {
  const d = start(CITIZEN);
  assert.equal(act.moveApplication(d, TODAY, 'app_002', 1), d);
  const inspector = start(HI);
  const rule = eng.activeRuleFor('ignoaps', inspector.rules, TODAY);
  assert.equal(act.publishRule(inspector, TODAY, rule, inspector.schemes[0]), inspector);
  assert.equal(act.saveMember({ ...d, session: null }, TODAY, d.members[0]).members, d.members);
});

test('ward report holds no names or phone numbers', () => {
  const d = start(ADMIN);
  const text = JSON.stringify(buildReport(d, TODAY));
  for (const m of d.members) assert.ok(!text.includes(m.name), m.name);
  for (const h of d.households) if (h.phone) assert.ok(!text.includes(h.phone));
});

// ---------- Rule editor ----------
test('publishing a rule keeps history, re-checks everyone and reports gains and losses', () => {
  const d = start(ADMIN);
  const scheme = d.schemes.find((s) => s.id === 'ignoaps');
  const old = eng.activeRuleFor('ignoaps', d.rules, TODAY);
  const younger = { ...old, all: old.all.map((c) => (c.field === 'age' ? { ...c, value: 50 } : c)) };
  const after = act.publishRule(d, TODAY, younger, scheme);
  assert.equal(eng.activeRuleFor('ignoaps', after.rules, TODAY).version, old.version + 1);
  assert.equal(eng.activeRuleFor('ignoaps', after.rules, addDays(TODAY, -1)).version, old.version);
  assert.ok(after.schemeAlerts[0].newlyEligible.some((x) => x.memberId === 'mem_007'));
  const older = act.publishRule(after, TODAY, { ...old, all: old.all.map((c) => (c.field === 'age' ? { ...c, value: 100 } : c)) }, scheme);
  assert.ok(older.schemeAlerts[0].noLongerEligibleCount > 0);
  assert.equal(eng.activeRuleFor('ignoaps', older.rules, TODAY).version, old.version + 2);
});

test('a rule dated ahead leaves today’s rule in force until then', () => {
  const d = start(ADMIN);
  const old = eng.activeRuleFor('ignoaps', d.rules, TODAY);
  const after = act.publishRule(d, TODAY, { ...old, effectiveFrom: addDays(TODAY, 10) }, d.schemes[0]);
  assert.equal(eng.activeRuleFor('ignoaps', after.rules, addDays(TODAY, 9)).version, old.version);
  assert.equal(eng.activeRuleFor('ignoaps', after.rules, addDays(TODAY, 10)).version, old.version + 1);
});

test('switching a scheme off removes it from results', () => {
  const d = start(ADMIN);
  const after = act.publishRule(d, TODAY, { ...eng.activeRuleFor('uip', d.rules, TODAY), active: false }, d.schemes.find((s) => s.id === 'uip'));
  assert.equal(check(after, person(after, 'mem_004')).uip, undefined);
});

// ---------- Work plan ----------
test('visit plan puts the most urgent household first and groups its tasks', () => {
  const plan = buildVisitPlan(scopeData(start(), ASHA), TODAY);
  assert.ok(plan.length > 0);
  assert.equal(plan[0].priority, 3);
  for (let i = 1; i < plan.length; i++) assert.ok(plan[i - 1].priority >= plan[i].priority);
  const lakshmi = plan.find((v) => v.household.id === 'hh_001');
  assert.ok(lakshmi.tasks.some((t) => t.kind === 'documents' && t.docs.includes(DOC.income)));
});

// ---------- Ranking model ----------
test('the model never scores a scheme the rules turned down, and cannot move one between groups', () => {
  const d = start();
  for (const m of d.members) {
    const list = Object.values(check(d, m));
    for (const r of list) assert.equal(r.mlRanking === undefined, r.outcome === 'not_eligible');
    const tiers = list.map(eng.resultTier);
    assert.deepEqual(tiers, [...tiers].sort((a, b) => b - a));
  }
});

test('the model card reports a tested gain and says the data is synthetic', () => {
  const meta = getHybridModelMetadata();
  assert.equal(meta.data.source, 'synthetic');
  assert.ok(meta.ensembleVsRules.low > 0);
  assert.ok(meta.metrics.ensemble.ndcg3 <= meta.metrics.ceiling.ndcg3 + 0.005);
  const w = meta.ensembleWeights;
  assert.ok(Math.abs(w.rf + w.gb + w.nn - 1) < 1e-9);
});

// ---------- Assistant ----------
function chat(text, memberId = 'mem_001', language = 'en') {
  const d = start();
  const member = person(d, memberId);
  const scoped = scopeData(d, { role: 'CITIZEN', name: '', householdId: member.householdId });
  return generateChatbotReply(text, {
    language, schemes: d.schemes, household: scoped.households[0], householdMembers: scoped.members, member,
    results: Object.values(check(d, member)),
    docsByScheme: Object.fromEntries(d.schemes.map((s) => [s.id, eng.activeRuleFor(s.id, d.rules, TODAY).docs])),
    events: care.allCareEvents(scoped, TODAY), applications: scoped.applications, lastSchemeId: chat.last,
  });
}

test('assistant: emergencies win over everything else', () => {
  assert.match(chat('Severe chest pain, what medicine?').text, /108/);
  assert.equal(chat('Complaint: my father is unconscious').tag, 'EMERGENCY');
  assert.equal(chat('അച്ഛന് നെഞ്ചുവേദന').tag, 'EMERGENCY');
  const crisis = chat('I want to die');
  assert.match(crisis.text, /14416/);
  assert.equal(crisis.tag, 'EMERGENCY');
});

test('assistant: refuses medical advice and eligibility decisions', () => {
  for (const q of ['Suggest medicine for fever', 'which tablet should I take', 'പനിക്ക് മരുന്ന്']) assert.equal(chat(q).tag, 'REFUSED', q);
  for (const q of ['Am I eligible for widow pension?', 'will I get the money', 'എനിക്ക് പെൻഷൻ കിട്ടുമോ']) assert.equal(chat(q).tag, 'REFUSED', q);
});

test('assistant: ordinary words do not trip the guardrails', () => {
  assert.equal(chat('Is my data secure?').tag, 'HANDOFF');
  assert.equal(chat('When is the medicine refill?').tag, 'ANSWER');
});

test('assistant: answers only from this household', () => {
  const d = start();
  const others = d.members.filter((m) => m.householdId !== 'hh_001').map((m) => m.name);
  for (const q of ['application status', 'next vaccine due', 'SMS: VACCINE', 'SCHEMES', 'why is she eligible']) {
    const text = chat(q).text;
    for (const n of others) assert.ok(!text.includes(n), `${q} revealed ${n}`);
  }
});

test('assistant: explains schemes and stored reasons', () => {
  const pension = chat('Explain Widow Pension');
  assert.match(pension.text, /2,000/);
  assert.doesNotMatch(pension.text, /1,600/);
  assert.match(chat('Tell me about Sthree Suraksha').text, /On hold/);
  assert.match(chat('Explain Agricultural Workers Pension').text, /^Agricultural Workers Pension/);
  assert.match(chat('why LIFE Mission').text, /Land owned/);
  assert.match(chat('why not PM-KISAN?').text, /does not meet/);
  assert.equal(chat('who won the cricket match').tag, 'HANDOFF');
});

test('assistant: takes down a complaint in the person’s own words', () => {
  const r = chat('Complaint: Medicine not given at the camp');
  assert.equal(r.tag, 'GRIEVANCE');
  assert.equal(r.grievanceText, 'Medicine not given at the camp');
  assert.equal(chat('Complaint').tag, 'HANDOFF');
});

test('dates: age and month arithmetic at the edges', () => {
  assert.equal(ageInYears('2000-02-29', '2026-02-28'), 25);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(ageInYears('2030-01-01', TODAY), -1);
});

test('assistant complaints are filed under the closest heading', () => {
  assert.equal(grievanceCategory('my pension application was rejected'), 'Rejected Application');
  assert.equal(grievanceCategory('wrong date of birth on the record'), 'Wrong Data');
  assert.equal(grievanceCategory('I have not received the money'), 'Missing Benefit');
  assert.equal(grievanceCategory('scholarship is late'), 'Delay');
});

test('a vaccine keeps the day it was really given, and never a future one', () => {
  const d = start();
  const event = care.allCareEvents(d, TODAY).find((e) => e.kind === 'vaccine' && care.isOpen(e));
  const dose = (x) => person(x, event.memberId).doses.find((v) => v.doseId === event.id.split(':')[2]);
  assert.equal(dose(act.completeCare(d, TODAY, event, addDays(TODAY, -3))).givenOn, addDays(TODAY, -3));
  assert.equal(act.completeCare(d, TODAY, event, addDays(TODAY, 1)), d);
});

test('assistant: everyday questions find the right scheme, in English, Malayalam and Manglish', () => {
  for (const [q, id] of [
    ['money for pregnant women', 'pmmvy'], ['is there any pension for old people', 'ignoaps'], ['help for building a house', 'life_mission'], ['hospital bills help', 'kasp_pmjay'],
    ['വിധവാ പെൻഷൻ എത്ര കിട്ടും', 'widow_pension'], ['ഗർഭിണികൾക്ക് എന്ത് സഹായം', 'pmmvy'], ['കർഷകർക്ക് പദ്ധതി ഉണ്ടോ', 'pm_kisan'],
    ['vidhava pension ethra kittum', 'widow_pension'], ['veedu vekkan sahayam', 'life_mission'], ['my husband passed away', 'widow_pension'], ['my father cannot walk', 'disability_pension'],
  ]) assert.equal(chat(q).schemeId, id, q);
  for (const q of ['hi', 'നമസ്കാരം', 'thank you', 'what schemes can I get', 'enikku enthokke kittum']) assert.equal(chat(q).tag, 'ANSWER', q);
  assert.match(chat('any pension?').text, /Disability Pension/);
  assert.match(chat('all schemes').text, /29 schemes[^]*Health\n• KASP/);
  assert.match(chat('അമ്മയ്ക്ക് 65 വയസ്സായി പെൻഷൻ കിട്ടുമോ').text, new RegExp(person(start(), 'mem_001')?.name ?? 'Lakshmi'));
  assert.equal(chat('nenju vedana').tag, 'EMERGENCY');
  assert.equal(chat('accident insurance').schemeId, 'pmsby');
  for (const q of ['accident on the road', 'had an accident, is there accident insurance']) assert.equal(chat(q).tag, 'EMERGENCY', q);
  assert.equal(chat('panikku marunnu').tag, 'REFUSED');
});

test('assistant: a follow-up question stays on the same scheme', () => {
  assert.equal(chat('what documents?').tag, 'HANDOFF');
  chat.last = 'widow_pension';
  try {
    assert.match(chat('what documents?').text, /^Widow Pension\nDocuments: Death certificate/);
    assert.match(chat('how much will I get').text, /2,000/);
    assert.match(chat('ആർക്കൊക്കെ കിട്ടും').text, /സ്ത്രീ/);
    assert.equal(chat('documents for LIFE mission').schemeId, 'life_mission');
  } finally {
    delete chat.last;
  }
});

test('assistant: official lines are found for the question, and every source is a government page', () => {
  const { officialText } = require('../.build/engine/officialText');
  const { OFFICIAL_SOURCES } = require('../.build/data/officialSources');
  const { SCHEMES_CATALOG } = require('../.build/data/schemesCatalog');
  assert.match(officialText('ignoaps', 'can I own a car').lines[0], /four-wheeler/);
  assert.match(officialText('ignoaps', 'വരുമാനം എത്ര വരെ').lines[0], /₹1,00,000/);
  assert.equal(officialText('aswasakiranam', 'income'), undefined);
  assert.equal(chat('income limit for old age pension').schemeId, 'ignoaps');
  for (const s of OFFICIAL_SOURCES) {
    assert.match(new URL(s.url).hostname, /\.gov\.in$/);
    for (const id of s.schemeIds) assert.ok(SCHEMES_CATALOG.some((x) => x.id === id), id);
  }
  chat.last = 'ignoaps';
  try {
    assert.match(chat('what about owning land').text, /official page/);
  } finally {
    delete chat.last;
  }
});

test('assistant: understands everyday questions it was not taught', () => {
  const Q = require('./chatQuestions.json');
  const { CHAT_EXAMPLES } = require('../.build/data/chatExamples');
  const taught = new Set(Object.values(CHAT_EXAMPLES).flat().map((x) => x.toLowerCase()));
  const right = (rows, key) => rows.filter(([q, id]) => chat(q, 'mem_001')[key] === id).length / rows.length;
  for (const set of [Q, Q.unseen]) {
    for (const [q] of [...set.schemes, ...set.doubts]) assert.ok(!taught.has(q.toLowerCase()), `taught the answer: ${q}`);
    assert.ok(right(set.schemes, 'schemeId') >= 0.8, 'schemes');
    assert.ok(right(set.doubts, 'doubtId') >= 0.8, 'doubts');
    assert.ok(set.neither.filter((q) => chat(q).tag === 'HANDOFF').length / set.neither.length >= 0.85, 'unrelated');
  }
});

test('assistant: explains every scheme and doubt in both languages', () => {
  const { SCHEME_ABOUT, DOUBTS } = require('../.build/data/chatAnswers');
  const { CHAT_EXAMPLES } = require('../.build/data/chatExamples');
  const ids = start().schemes.map((s) => s.id);
  assert.deepEqual(Object.keys(SCHEME_ABOUT).sort(), [...ids].sort());
  assert.deepEqual(Object.keys(CHAT_EXAMPLES).sort(), [...ids, ...Object.keys(DOUBTS), 'none'].sort());
  for (const s of start().schemes) assert.ok(chat(`explain ${s.name}`).text.includes(SCHEME_ABOUT[s.id][0]), s.id);
  assert.match(chat('can I get two pensions?', 'mem_001', 'ml').text, /രണ്ടെണ്ണം/);
});

test('assistant: better understanding does not loosen the guardrails', () => {
  for (const q of ['free medicine for my fever', 'free treatment for my cough', 'should I stop taking insulin, it costs money', 'which free tablets for heart pain']) assert.equal(chat(q).tag, 'REFUSED', q);
  for (const q of ['my husband died and I want to die', 'surgery cost, chest pain now']) assert.equal(chat(q).tag, 'EMERGENCY', q);
  assert.equal(chat('free treatment card').schemeId, 'kasp_pmjay');
  assert.equal(chat('is my neighbour getting pension').tag, 'HANDOFF');
  assert.equal(chat('has my pension money come').doubtId, undefined);
});
