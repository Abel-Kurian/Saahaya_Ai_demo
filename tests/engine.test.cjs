const assert = require('node:assert/strict');
const test = require('node:test');
const { DEFAULT_RULES, SCHEMES_CATALOG } = require('../.tmp-test/data/schemesCatalog.js');
const {
  SEED_APPLICATIONS,
  SEED_HOUSEHOLDS,
  SEED_MEMBERS,
  SEED_VACCINATIONS,
} = require('../.tmp-test/data/seedData.js');
const { generateChatbotReply } = require('../.tmp-test/engine/chatbotEngine.js');
const {
  evaluateMemberAllSchemes,
  findNewlyEligibleAfterRuleUpdate,
} = require('../.tmp-test/engine/eligibilityEngine.js');
const { getHybridModelMetadata } = require('../.tmp-test/engine/mlRanker.js');

test('Catalog contains all 19 Kerala and Central schemes with active rules', () => {
  assert.equal(SCHEMES_CATALOG.length, 19);
  for (const scheme of SCHEMES_CATALOG) {
    const activeRule = DEFAULT_RULES.find((r) => r.schemeId === scheme.id && r.active);
    assert.ok(activeRule, `Missing active rule for ${scheme.id}`);
  }
});

test('Eligibility engine evaluates Lakshmi Amma accurately across schemes', () => {
  const hh = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_001');
  const lakshmi = SEED_MEMBERS.find((m) => m.id === 'mem_001');
  const results = evaluateMemberAllSchemes(lakshmi, hh, SCHEMES_CATALOG, DEFAULT_RULES);
  const eligibleIds = results.filter((r) => r.outcome === 'eligible').map((r) => r.scheme.id);

  assert.ok(eligibleIds.includes('ignoaps'));
  assert.ok(eligibleIds.includes('agri_pension'));
  assert.ok(eligibleIds.includes('widow_pension'));
  assert.ok(eligibleIds.includes('life_mission'));
  assert.ok(eligibleIds.includes('pm_ujjwala'));
  assert.ok(eligibleIds.includes('kasp_pmjay'));
  assert.ok(!eligibleIds.includes('pmmvy'));
});

test('Eligibility engine enforces exclusion rules for Fathima Beevi (onOtherPension)', () => {
  const hh = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_003');
  const fathima = SEED_MEMBERS.find((m) => m.id === 'mem_006');
  const results = evaluateMemberAllSchemes(fathima, hh, SCHEMES_CATALOG, DEFAULT_RULES);
  const byId = new Map(results.map((r) => [r.scheme.id, r]));

  assert.equal(byId.get('disability_pension').outcome, 'eligible');
  assert.equal(byId.get('aswasakiranam').outcome, 'eligible');
  assert.equal(byId.get('ayushman_vay_vandana').outcome, 'eligible');
  assert.equal(byId.get('widow_pension').outcome, 'not_eligible');
});

test('Eligibility engine matches maternal, child, farmer, student, and unmarried women schemes', () => {
  const hh1 = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_001');
  const hh2 = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_002');
  const hh3 = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_003');

  const anitha = SEED_MEMBERS.find((m) => m.id === 'mem_002');
  const rajan = SEED_MEMBERS.find((m) => m.id === 'mem_003');
  const meera = SEED_MEMBERS.find((m) => m.id === 'mem_004');
  const karthik = SEED_MEMBERS.find((m) => m.id === 'mem_005');
  const suhara = SEED_MEMBERS.find((m) => m.id === 'mem_007');

  const eligibleOf = (m, h) =>
    evaluateMemberAllSchemes(m, h, SCHEMES_CATALOG, DEFAULT_RULES)
      .filter((r) => r.outcome === 'eligible')
      .map((r) => r.scheme.id);

  assert.ok(eligibleOf(anitha, hh1).includes('pmmvy'));
  assert.ok(eligibleOf(anitha, hh1).includes('jsy'));
  assert.ok(eligibleOf(rajan, hh2).includes('pm_kisan'));
  assert.ok(eligibleOf(meera, hh2).includes('uip'));
  assert.ok(eligibleOf(meera, hh2).includes('sukanya_samriddhi'));
  assert.ok(eligibleOf(karthik, hh2).includes('egrantz'));
  assert.ok(eligibleOf(suhara, hh3).includes('unmarried_women_pension'));
});

test('Rule Editor re-check detects newly eligible members when age threshold is lowered', () => {
  const igScheme = SCHEMES_CATALOG.find((s) => s.id === 'ignoaps');
  const oldRule = DEFAULT_RULES.find((r) => r.schemeId === 'ignoaps');
  const newRule = {
    ...oldRule,
    version: oldRule.version + 1,
    all: oldRule.all.map((c) => (c.field === 'age' ? { ...c, value: 50, label: 'Age >= 50' } : c)),
  };

  const newly = findNewlyEligibleAfterRuleUpdate(
    igScheme,
    oldRule,
    newRule,
    SEED_HOUSEHOLDS,
    SEED_MEMBERS
  );
  assert.ok(newly.some((n) => n.member.id === 'mem_007'));
});

test('Chatbot enforces emergency 108, policy refusals, DB grounding, SMS keywords, and grievance logging', () => {
  let logged = '';
  const hh1 = SEED_HOUSEHOLDS[0];
  const lakshmi = SEED_MEMBERS[0];
  const stored = evaluateMemberAllSchemes(lakshmi, hh1, SCHEMES_CATALOG, DEFAULT_RULES);

  const ctx = {
    language: 'en',
    schemes: SCHEMES_CATALOG,
    selectedMember: lakshmi,
    selectedMemberResults: stored,
    vaccinations: SEED_VACCINATIONS,
    applications: SEED_APPLICATIONS,
    onLogGrievance: (txt) => {
      logged = txt;
    },
  };

  const emergency = generateChatbotReply('Severe chest pain right now', ctx);
  assert.equal(emergency.tag, 'EMERGENCY-108');
  assert.match(emergency.text, /108/);

  const eligRefusal = generateChatbotReply('Am I eligible for Widow Pension?', ctx);
  assert.equal(eligRefusal.tag, 'REFUSED-POLICY');

  const medRefusal = generateChatbotReply('Suggest medicine for fever', ctx);
  assert.equal(medRefusal.tag, 'REFUSED-POLICY');

  const dbScheme = generateChatbotReply('Explain Widow Pension', ctx);
  assert.equal(dbScheme.tag, 'DB-GROUNDED');
  assert.match(dbScheme.text, /Widow Pension/);
  assert.doesNotMatch(dbScheme.text, /IGNOAPS/);
  assert.match(dbScheme.text, /1,600/);

  const agriScheme = generateChatbotReply('Explain Agricultural Workers Pension', ctx);
  assert.equal(agriScheme.tag, 'DB-GROUNDED');
  assert.match(agriScheme.text, /Agricultural Workers Pension/);

  const smsVac = generateChatbotReply('SMS: VACCINE', ctx);
  assert.equal(smsVac.tag, 'SMS-KEYWORD');
  assert.match(smsVac.text, /Meera Rajan/);

  const grv = generateChatbotReply('Complaint: Ration card link failed', ctx);
  assert.equal(grv.tag, 'GRIEVANCE-LOGGED');
  assert.equal(logged, 'Ration card link failed');
});

test('Hybrid ML ranker scores eligible schemes with RF+GB+NN, exposes metrics, and never promotes not_eligible', () => {
  const meta = getHybridModelMetadata();
  assert.equal(meta.modelName, 'Sahaaya-Hybrid-Ranker-v1');
  assert.equal(meta.featureCount, 26);
  assert.ok(meta.metrics.hybridEnsemble.accuracy > meta.metrics.rulesBaseline.accuracy);
  assert.ok(meta.metrics.hybridEnsemble.rocAuc > 0.95);

  const hh = SEED_HOUSEHOLDS.find((h) => h.id === 'hh_001');
  const lakshmi = SEED_MEMBERS.find((m) => m.id === 'mem_001');
  const results = evaluateMemberAllSchemes(lakshmi, hh, SCHEMES_CATALOG, DEFAULT_RULES);

  const eligible = results.filter((r) => r.outcome === 'eligible');
  const notEligible = results.filter((r) => r.outcome === 'not_eligible');

  assert.ok(eligible.length > 0);
  for (const r of eligible) {
    assert.ok(r.mlRanking, `Expected mlRanking for eligible scheme ${r.scheme.id}`);
    assert.ok(r.mlRanking.ensemblePct >= 0 && r.mlRanking.ensemblePct <= 100);
    assert.ok(r.mlRanking.rfPct >= 0 && r.mlRanking.rfPct <= 100);
    assert.ok(r.mlRanking.gbPct >= 0 && r.mlRanking.gbPct <= 100);
    assert.ok(r.mlRanking.nnPct >= 0 && r.mlRanking.nnPct <= 100);
    assert.ok(r.mlRanking.drivers.length > 0);
  }
  for (const r of notEligible) {
    assert.equal(r.mlRanking, undefined, `ML must not score not_eligible scheme ${r.scheme.id}`);
  }
});
