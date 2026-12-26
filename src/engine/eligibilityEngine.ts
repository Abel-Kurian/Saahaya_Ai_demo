import {
  EligibilityOutcome,
  EligibilityResult,
  EligibilityRule,
  Household,
  Member,
  RuleCondition,
  Scheme,
} from '../types/models';
import { scoreWithHybridModel } from './mlRanker';

export function computeAgeYears(dob: string, refDate: Date = new Date()): number {
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return -1;
  let age = refDate.getFullYear() - birth.getFullYear();
  const m = refDate.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && refDate.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

interface NormalizedFacts {
  member: Record<string, unknown>;
  household: Record<string, unknown>;
}

export function normalizeFacts(member: Member, household: Household): NormalizedFacts {
  const age = computeAgeYears(member.dob);
  return {
    member: {
      ...member,
      age,
    },
    household: {
      ...household,
    },
  };
}

function getFieldValue(facts: NormalizedFacts, cond: RuleCondition): unknown {
  const bag = cond.scope === 'member' ? facts.member : facts.household;
  return bag[cond.field];
}

function checkCondition(actual: unknown, cond: RuleCondition): 'pass' | 'fail' | 'missing' {
  if (actual === undefined || actual === null || actual === '' || (cond.field === 'age' && actual === -1)) {
    return 'missing';
  }
  const target = cond.value;
  switch (cond.op) {
    case '=':
      return actual === target ? 'pass' : 'fail';
    case '!=':
      return actual !== target ? 'pass' : 'fail';
    case '>=':
      return typeof actual === 'number' && typeof target === 'number' && actual >= target ? 'pass' : 'fail';
    case '<=':
      return typeof actual === 'number' && typeof target === 'number' && actual <= target ? 'pass' : 'fail';
    case '>':
      return typeof actual === 'number' && typeof target === 'number' && actual > target ? 'pass' : 'fail';
    case '<':
      return typeof actual === 'number' && typeof target === 'number' && actual < target ? 'pass' : 'fail';
    case 'in':
      return Array.isArray(target) && target.includes(actual as string | number) ? 'pass' : 'fail';
    case 'not_in':
      return Array.isArray(target) && !target.includes(actual as string | number) ? 'pass' : 'fail';
    default:
      return 'fail';
  }
}

export function evaluateRuleForMember(
  member: Member,
  household: Household,
  scheme: Scheme,
  rule: EligibilityRule
): EligibilityResult {
  const facts = normalizeFacts(member, household);
  const matchedReasons: string[] = [];
  const failedReasons: string[] = [];
  const missingFields: string[] = [];

  for (const cond of rule.all) {
    const actual = getFieldValue(facts, cond);
    const status = checkCondition(actual, cond);
    if (status === 'pass') {
      matchedReasons.push(cond.label);
    } else if (status === 'missing') {
      missingFields.push(`${cond.scope}.${cond.field}`);
    } else {
      failedReasons.push(`Not met: ${cond.label}`);
    }
  }

  if (rule.any && rule.any.length > 0) {
    const anyPassed: string[] = [];
    const anyMissing: string[] = [];
    for (const cond of rule.any) {
      const actual = getFieldValue(facts, cond);
      const status = checkCondition(actual, cond);
      if (status === 'pass') anyPassed.push(cond.label);
      else if (status === 'missing') anyMissing.push(`${cond.scope}.${cond.field}`);
    }
    if (anyPassed.length > 0) {
      matchedReasons.push(...anyPassed);
    } else if (anyMissing.length > 0 && failedReasons.length === 0) {
      missingFields.push(...anyMissing);
    } else {
      failedReasons.push(`None met: ${rule.any.map((c) => c.label).join(' OR ')}`);
    }
  }

  if (rule.none && rule.none.length > 0) {
    for (const cond of rule.none) {
      const actual = getFieldValue(facts, cond);
      const status = checkCondition(actual, cond);
      if (status === 'pass') {
        // 'none' condition matched the exclusion trigger!
        failedReasons.push(`Excluded: ${cond.label}`);
      } else if (status === 'fail') {
        matchedReasons.push(cond.label);
      }
    }
  }

  let outcome: EligibilityOutcome = 'eligible';
  if (failedReasons.length > 0) {
    outcome = 'not_eligible';
  } else if (missingFields.length > 0) {
    outcome = 'missing_info';
  }

  const docsHeld = rule.docs.filter((doc) =>
    member.heldDocuments.some((held) => held.toLowerCase().includes(doc.toLowerCase().split(' ')[0]))
  );

  const docRatio = rule.docs.length > 0 ? docsHeld.length / rule.docs.length : 1;
  const score =
    (outcome === 'eligible' ? 10000 : outcome === 'missing_info' ? 3000 : 0) +
    scheme.monthlyValueInr +
    rule.urgency * 400 +
    Math.round(docRatio * 250);

  return {
    scheme,
    ruleVersion: rule.version,
    outcome,
    matchedReasons,
    failedReasons,
    missingFields,
    docsRequired: rule.docs,
    docsHeld,
    score,
  };
}

export function evaluateMemberAllSchemes(
  member: Member,
  household: Household,
  schemes: Scheme[],
  rules: EligibilityRule[]
): EligibilityResult[] {
  const age = computeAgeYears(member.dob);
  const results: EligibilityResult[] = [];
  for (const scheme of schemes) {
    const activeRule = rules.find((r) => r.schemeId === scheme.id && r.active);
    if (!activeRule) continue;
    const baseResult = evaluateRuleForMember(member, household, scheme, activeRule);
    const mlRanking = scoreWithHybridModel(member, household, age, baseResult, activeRule);
    results.push({
      ...baseResult,
      mlRanking,
    });
  }

  const tierRank = (o: EligibilityOutcome) =>
    o === 'eligible' ? 2 : o === 'missing_info' ? 1 : 0;

  return results.sort((a, b) => {
    const tDiff = tierRank(b.outcome) - tierRank(a.outcome);
    if (tDiff !== 0) return tDiff;
    const mlDiff = (b.mlRanking?.ensemblePct ?? 0) - (a.mlRanking?.ensemblePct ?? 0);
    if (mlDiff !== 0) return mlDiff;
    return b.score - a.score;
  });
}

export function findNewlyEligibleAfterRuleUpdate(
  scheme: Scheme,
  oldRule: EligibilityRule | undefined,
  newRule: EligibilityRule,
  households: Household[],
  members: Member[]
): { member: Member; household: Household }[] {
  const newlyEligible: { member: Member; household: Household }[] = [];
  for (const member of members) {
    const household = households.find((h) => h.id === member.householdId);
    if (!household) continue;
    const prevOutcome = oldRule
      ? evaluateRuleForMember(member, household, scheme, oldRule).outcome
      : 'not_eligible';
    const nextOutcome = evaluateRuleForMember(member, household, scheme, newRule).outcome;
    if (prevOutcome !== 'eligible' && nextOutcome === 'eligible') {
      newlyEligible.push({ member, household });
    }
  }
  return newlyEligible;
}
