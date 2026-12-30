import {
  CheckStatus,
  ConditionCheck,
  EligibilityOutcome,
  EligibilityResult,
  EligibilityRule,
  Household,
  Member,
  RuleCondition,
  RuleGroup,
  Scheme,
} from '../types/models';
import { ageInYears, todayISO } from '../utils/dates';
import { documentState } from './documents';
import { scoreWithHybridModel } from './mlRanker';

export interface EvaluationContext {
  /** Everyone in the household. Needed for household-wide facts such as "has a government employee". */
  householdMembers?: Member[];
  today?: string;
  /** Skips the ranking model where only the outcome matters, such as ward totals. Much faster. */
  unranked?: boolean;
}

interface Facts {
  member: Record<string, unknown>;
  household: Record<string, unknown>;
}

export function normalizeFacts(member: Member, household: Household, ctx: EvaluationContext = {}): Facts {
  const people = ctx.householdMembers ?? [member];
  const age = ageInYears(member.dob, ctx.today);
  return {
    member: { ...member, age: age < 0 ? undefined : age },
    household: { ...household, hasGovtEmployee: people.some((p) => p.occupation === 'govt_employee') },
  };
}

function checkCondition(actual: unknown, cond: RuleCondition): CheckStatus {
  if (actual === undefined || actual === null || actual === '') return 'missing';
  const target = cond.value;
  const numeric = typeof actual === 'number' && typeof target === 'number';
  let ok = false;
  switch (cond.op) {
    case '=': ok = actual === target; break;
    case '!=': ok = actual !== target; break;
    case '>=': ok = numeric && actual >= target; break;
    case '<=': ok = numeric && actual <= target; break;
    case '>': ok = numeric && actual > target; break;
    case '<': ok = numeric && actual < target; break;
    case 'in': ok = Array.isArray(target) && target.includes(actual as string | number); break;
    case 'not_in': ok = Array.isArray(target) && !target.includes(actual as string | number); break;
  }
  return ok ? 'pass' : 'fail';
}

/** The rule version in force on a given day, or undefined if the scheme has none. */
export function activeRuleFor(
  schemeId: string,
  rules: EligibilityRule[],
  today: string = todayISO()
): EligibilityRule | undefined {
  return rules
    .filter(
      (r) => r.schemeId === schemeId && r.active && r.effectiveFrom <= today && (!r.effectiveTo || r.effectiveTo >= today)
    )
    .sort((a, b) => b.version - a.version)[0];
}

export function evaluateRuleForMember(
  member: Member,
  household: Household,
  scheme: Scheme,
  rule: EligibilityRule,
  ctx: EvaluationContext = {}
): EligibilityResult {
  const today = ctx.today ?? todayISO();
  const facts = normalizeFacts(member, household, { ...ctx, today });

  const run = (conds: RuleCondition[] | undefined, group: RuleGroup): ConditionCheck[] =>
    (conds ?? []).map((condition) => {
      const raw = checkCondition(facts[condition.scope][condition.field], condition);
      // For an exclusion, matching the condition is what rules the person out.
      const status = group === 'none' && raw !== 'missing' ? (raw === 'pass' ? 'fail' : 'pass') : raw;
      return { group, condition, status };
    });

  const all = run(rule.all, 'all');
  const none = run(rule.none, 'none');
  let any = run(rule.any, 'any');
  const anyPassed = any.some((c) => c.status === 'pass');
  // Once one alternative is met, the others no longer matter.
  if (anyPassed) any = any.filter((c) => c.status === 'pass');
  const anyOpen = !anyPassed && any.some((c) => c.status === 'missing');
  const anyFailed = any.length > 0 && !anyPassed && !anyOpen;

  const checks = [...all, ...any, ...none];
  const strict = [...all, ...none];

  const failedReasons = strict.filter((c) => c.status === 'fail').map((c) => c.condition.label);
  if (anyFailed) failedReasons.push(any.map((c) => c.condition.label).join(' or '));

  const missing = [...strict.filter((c) => c.status === 'missing'), ...(anyOpen ? any.filter((c) => c.status === 'missing') : [])];
  const missingFields = Array.from(new Set(missing.map((c) => `${c.condition.scope}.${c.condition.field}`)));

  const outcome: EligibilityOutcome =
    failedReasons.length > 0 ? 'not_eligible' : missingFields.length > 0 ? 'missing_info' : 'eligible';

  const states = rule.docs.map((d) => ({ d, state: documentState(d, member.documents, today) }));
  const docsHeld = states.filter((s) => s.state === 'held').map((s) => s.d);
  const docsExpired = states.filter((s) => s.state === 'expired').map((s) => s.d);
  const docRatio = rule.docs.length > 0 ? docsHeld.length / rule.docs.length : 1;

  return {
    scheme,
    ruleVersion: rule.version,
    outcome,
    checks,
    matchedReasons: checks.filter((c) => c.status === 'pass').map((c) => c.condition.label),
    failedReasons,
    missingFields,
    docsRequired: rule.docs,
    docsHeld,
    docsExpired,
    score: scheme.monthlyValueInr + rule.urgency * 400 + Math.round(docRatio * 250) - (outcome === 'missing_info' ? 500 : 0),
  };
}

/** Open schemes first, then ones needing answers, then ones that are not taking applications. */
export function resultTier(r: EligibilityResult): number {
  if (r.outcome === 'not_eligible') return 0;
  if (r.scheme.availability !== 'open') return 1;
  return r.outcome === 'missing_info' ? 2 : 3;
}

export function evaluateMemberAllSchemes(
  member: Member,
  household: Household,
  schemes: Scheme[],
  rules: EligibilityRule[],
  ctx: EvaluationContext = {}
): EligibilityResult[] {
  const today = ctx.today ?? todayISO();
  const results: EligibilityResult[] = [];
  for (const scheme of schemes) {
    const rule = activeRuleFor(scheme.id, rules, today);
    // Nothing to suggest for a scheme they already receive.
    if (!rule || member.schemesReceived.includes(scheme.id)) continue;
    const base = evaluateRuleForMember(member, household, scheme, rule, { ...ctx, today });
    results.push({ ...base, mlRanking: ctx.unranked ? undefined : scoreWithHybridModel(member, household, base, rule, today) });
  }
  // The model only orders schemes inside a tier. It can never move one between tiers.
  return results.sort(
    (a, b) =>
      resultTier(b) - resultTier(a) ||
      (b.mlRanking?.ensemblePct ?? 0) - (a.mlRanking?.ensemblePct ?? 0) ||
      b.score - a.score
  );
}

export interface RuleImpact {
  eligibleNow: { member: Member; household: Household }[];
  newlyEligible: { member: Member; household: Household }[];
  noLongerEligible: { member: Member; household: Household }[];
}

/** Re-checks every household against a draft rule and reports who gains and who loses. */
export function compareRules(
  scheme: Scheme,
  oldRule: EligibilityRule | undefined,
  newRule: EligibilityRule | undefined,
  households: Household[],
  members: Member[],
  today: string = todayISO()
): RuleImpact {
  const impact: RuleImpact = { eligibleNow: [], newlyEligible: [], noLongerEligible: [] };
  const homes = new Map(households.map((x) => [x.id, x]));
  const people = new Map<string, Member[]>();
  for (const m of members) people.set(m.householdId, [...(people.get(m.householdId) ?? []), m]);
  for (const member of members) {
    const household = homes.get(member.householdId);
    if (!household) continue;
    const ctx = { today, householdMembers: people.get(household.id) };
    const isEligible = (rule?: EligibilityRule) =>
      !!rule && evaluateRuleForMember(member, household, scheme, rule, ctx).outcome === 'eligible';
    const before = isEligible(oldRule);
    const after = isEligible(newRule);
    if (after) impact.eligibleNow.push({ member, household });
    if (after && !before) impact.newlyEligible.push({ member, household });
    if (before && !after) impact.noLongerEligible.push({ member, household });
  }
  return impact;
}
