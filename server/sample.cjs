const { join } = require('node:path');
const app = (file) => require(join(__dirname, '../.build', file));

const PLACE = 'mulanthuruthy';
const wardId = (name) => `${PLACE}-${name.toLowerCase().replace(/\s+/g, '-')}`;

/** Puts in the app's scheme list and its invented families. Aadhaar digits are left out on purpose. */
async function fill(db, password) {
  const { SCHEMES_CATALOG, DEFAULT_RULES } = app('data/schemesCatalog.js');
  const { buildSeed, DEMO_PROFILES } = app('data/seedData.js');
  const seed = buildSeed();
  const add = (table, row) => {
    const keys = Object.keys(row);
    return db.query(`insert into ${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row).map((v) => v ?? null));
  };

  await add('panchayats', { id: PLACE, name: seed.households[0].panchayat });
  for (const name of new Set(seed.households.map((h) => h.ward))) await add('wards', { id: wardId(name), panchayat_id: PLACE, name });
  for (const s of SCHEMES_CATALOG) {
    await add('schemes', {
      panchayat_id: PLACE, id: s.id, name: s.name, name_ml: s.nameMl, level: s.level, category: s.category, benefit: s.benefit, benefit_ml: s.benefitMl,
      monthly_value_inr: s.monthlyValueInr, per_household: !!s.perHousehold, is_social_pension: !!s.isSocialPension, no_application: !!s.noApplication,
      renewal_months: s.renewalMonths, where_to_apply: s.whereToApply, availability: s.availability, status_note: s.statusNote, status_note_ml: s.statusNoteMl, last_checked: s.lastChecked,
    });
  }
  for (const r of DEFAULT_RULES) {
    await add('scheme_rules', {
      panchayat_id: PLACE, scheme_id: r.schemeId, version: r.version, active: r.active, effective_from: r.effectiveFrom, effective_to: r.effectiveTo,
      conditions: JSON.stringify({ all: r.all, any: r.any, none: r.none }), documents: r.docs, urgency: r.urgency,
    });
  }
  for (const h of seed.households) {
    await add('households', {
      id: h.id, panchayat_id: PLACE, ward_id: wardId(h.ward), head_name: h.headName, area_type: h.areaType, ration_card: h.rationCardType, income_band: h.incomeBand,
      income_up_to_1_lakh: h.incomeUpTo1Lakh, land_cents: h.landCents, house_type: h.houseType, has_lpg: h.hasLpg, has_pmjay_secc: h.hasPmJaySecc, phone: h.phone || null,
      phone_owner: h.phoneOwner, language: h.preferredLanguage, sms_consent: h.smsConsent, data_consent: h.dataConsent, consent_date: h.consentDate,
    });
  }
  for (const m of seed.members) {
    await add('members', {
      id: m.id, household_id: m.householdId, name: m.name, dob: m.dob, gender: m.gender, marital_status: m.maritalStatus, relation: m.relationToHead, caste: m.casteCategory,
      is_fisher_family: m.isFisherFamily, occupation: m.occupation, monthly_income: m.monthlyIncome, is_tax_payer: m.isTaxPayer, has_epf_esi: m.hasEpfEsi,
      has_service_pension: m.hasServicePension, on_other_pension: m.onOtherPension, disability_type: m.disabilityType || null, disability_pct: m.disabilityPct,
      is_bedridden: m.isBedridden, carer_name: m.carerName, is_pregnant: m.isPregnant, due_date: m.edd, living_children: m.livingChildrenCount,
      second_child_is_girl: m.secondChildIsGirl, hospital_delivery_planned: m.institutionalDeliveryPlanned, chronic_conditions: m.chronicConditions,
      is_studying: m.isStudying, education_level: m.educationLevel, course: m.courseLevel, schemes_received: m.schemesReceived,
    });
    for (const d of m.documents) await add('member_documents', { member_id: m.id, type: d.type, valid_until: d.validUntil, source: d.source, added_on: d.addedOn });
    for (const d of m.doses) await add('vaccine_doses', { member_id: m.id, dose_id: d.doseId, given_on: d.givenOn });
    for (const v of m.ancVisits) await add('pregnancy_visits', { member_id: m.id, visit_no: v.visitNo, done_on: v.doneOn });
  }
  for (const f of seed.chronicFollowUps) {
    await add('follow_ups', { id: f.id, member_id: f.memberId, next_visit: f.nextVisit, refill_due: f.refillDue });
    for (const [i, r] of f.readings.entries()) await add('readings', { id: `${f.id}-${i}`, member_id: f.memberId, taken_on: r.on, systolic: r.systolic, diastolic: r.diastolic, sugar: r.sugar, note: r.note });
  }
  for (const a of seed.applications) {
    await add('applications', { id: a.id, panchayat_id: PLACE, household_id: a.householdId, member_id: a.memberId, scheme_id: a.schemeId, status: a.status, renew_on: a.renewOn });
    for (const s of a.history) await add('application_steps', { application_id: a.id, status: s.status, reached_on: s.on });
  }
  for (const g of seed.grievances) {
    await add('grievances', {
      id: g.id, household_id: g.householdId, ward_id: wardId(g.ward), application_id: g.applicationId, category: g.category, body: g.text, status: g.status,
      assigned_to: g.assignedTo, created_on: g.createdAt.slice(0, 10), closed_on: g.closedOn, resolution: g.resolution,
    });
  }
  const { asha, inspector, admin, citizen } = DEMO_PROFILES;
  const account = async (id, name, role, extra) => {
    await add('accounts', { id: `acc_${id}`, panchayat_id: PLACE, username: id, name, role, must_change: false, ...extra });
    await add('credentials', { account_id: `acc_${id}`, ...password });
  };
  await account('sunitha', asha.name, 'ASHA', { ward_id: wardId(asha.ward) });
  await account('biju', inspector.name, 'HI');
  await account('admin', admin.name, 'ADMIN');
  await account('rajan', citizen.name, 'CITIZEN', { household_id: citizen.householdId });
}

module.exports = { fill };
