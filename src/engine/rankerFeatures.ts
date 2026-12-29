import { EligibilityResult, EligibilityRule, Household, Member, RankFactor } from '../types/models';
import { ageInYears } from '../utils/dates';

/**
 * Features shared by training and the app, so the two can never drift apart.
 *
 * Caste is left out on purpose. Where the law gives priority by caste, the eligibility rules already
 * apply it openly. A hidden second weighting in a model would be hard to justify or audit.
 */
export const FEATURE_NAMES = [
  'age',
  'isElderly',
  'monthlyIncome',
  'isBpl',
  'isLowIncome',
  'isPriorityRation',
  'disabilityPct',
  'isBedridden',
  'isPregnant',
  'isWidowedOrDeserted',
  'isRural',
  'landCents',
  'monthlyValueInr',
  'urgency',
  'docsHeldRatio',
  'docsMissing',
  'isMissingInfo',
  'missingFieldCount',
  'ixVulnerableValue',
  'ixDocsValue',
  'ixLowIncomeValue',
] as const;

/** Which features stand behind each factor shown to the ASHA worker. */
export const FACTOR_FEATURES: Record<RankFactor['factor'], (typeof FEATURE_NAMES)[number][]> = {
  value: ['monthlyValueInr'],
  urgency: ['urgency'],
  documents: ['docsHeldRatio', 'docsMissing', 'ixDocsValue'],
  missing: ['isMissingInfo', 'missingFieldCount'],
  vulnerability: ['disabilityPct', 'isBedridden', 'isPregnant', 'isWidowedOrDeserted', 'ixVulnerableValue'],
  income: ['monthlyIncome', 'isBpl', 'isLowIncome', 'isPriorityRation', 'landCents', 'ixLowIncomeValue'],
  age: ['age', 'isElderly'],
};

export function extractFeatures(
  member: Member,
  household: Household,
  result: Pick<EligibilityResult, 'scheme' | 'outcome' | 'missingFields' | 'docsHeld' | 'docsRequired'>,
  rule: Pick<EligibilityRule, 'urgency'>,
  today: string
): number[] {
  const age = Math.max(0, ageInYears(member.dob, today));
  const bit = (x: boolean) => (x ? 1 : 0);
  const widowed = member.maritalStatus === 'widowed' || member.maritalStatus === 'deserted';
  const lowIncome = household.incomeBand === 'BPL' || household.incomeBand === 'LOW';
  const vulnerable = member.isBedridden || member.disabilityPct >= 40 || member.isPregnant || widowed || age >= 65;
  const held = result.docsRequired.length ? result.docsHeld.length / result.docsRequired.length : 1;
  const value = result.scheme.monthlyValueInr;
  return [
    age,
    bit(age >= 60),
    member.monthlyIncome ?? 0,
    bit(household.incomeBand === 'BPL'),
    bit(lowIncome),
    bit(household.rationCardType === 'AAY' || household.rationCardType === 'PHH'),
    member.disabilityPct,
    bit(member.isBedridden),
    bit(member.isPregnant),
    bit(widowed),
    bit(household.areaType === 'rural'),
    household.landCents ?? 0,
    value,
    rule.urgency,
    held,
    result.docsRequired.length - result.docsHeld.length,
    bit(result.outcome === 'missing_info'),
    result.missingFields.length,
    bit(vulnerable) * value,
    held * value,
    bit(lowIncome) * value,
  ];
}
