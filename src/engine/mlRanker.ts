import {
  EligibilityResult,
  EligibilityRule,
  Household,
  Member,
  MlRankingInfo,
} from '../types/models';
import modelArtifact from './hybridRankerModel.json';

interface TreeLeaf {
  leaf: true;
  value: number;
}

interface TreeBranch {
  leaf: false;
  f: number;
  t: number;
  l: TreeNode;
  r: TreeNode;
}

type TreeNode = TreeLeaf | TreeBranch;

interface HybridModelArtifact {
  modelName: string;
  architecture: string;
  trainedAt: string;
  featureNames: string[];
  scaler: {
    means: number[];
    stds: number[];
  };
  ensembleWeights: {
    rf: number;
    gb: number;
    nn: number;
  };
  metrics: {
    trainSamples: number;
    testSamples: number;
    rulesBaseline: ModelMetrics;
    randomForest: ModelMetrics;
    gradientBoosting: ModelMetrics;
    neuralNetwork: ModelMetrics;
    hybridEnsemble: ModelMetrics;
  };
  rfTrees: TreeNode[];
  gbModel: {
    initLogOdds: number;
    learningRate: number;
    trees: TreeNode[];
  };
  mlpModel: {
    W1: number[][];
    b1: number[];
    W2: number[];
    b2: number;
  };
}

export interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
}

const MODEL = modelArtifact as unknown as HybridModelArtifact;

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function evalTree(tree: TreeNode, x: number[]): number {
  let node: TreeNode = tree;
  while (!node.leaf) {
    node = x[node.f] <= node.t ? node.l : node.r;
  }
  return node.value;
}

function predictRF(x: number[]): number {
  let sum = 0;
  for (const tree of MODEL.rfTrees) {
    sum += evalTree(tree, x);
  }
  return sum / MODEL.rfTrees.length;
}

function predictGB(x: number[]): number {
  let logOdds = MODEL.gbModel.initLogOdds;
  for (const tree of MODEL.gbModel.trees) {
    logOdds += MODEL.gbModel.learningRate * evalTree(tree, x);
  }
  return sigmoid(logOdds);
}

function predictMLP(x: number[]): number {
  const { W1, b1, W2, b2 } = MODEL.mlpModel;
  let z2 = b2;
  for (let h = 0; h < b1.length; h++) {
    let s = b1[h];
    const row = W1[h];
    for (let j = 0; j < x.length; j++) {
      s += row[j] * x[j];
    }
    const a1 = s > 0 ? s : 0;
    z2 += W2[h] * a1;
  }
  return sigmoid(z2);
}

function standardize(raw: number[]): number[] {
  const { means, stds } = MODEL.scaler;
  return raw.map((val, j) => (val - means[j]) / (stds[j] || 1));
}

export function extractRankerFeatures(
  member: Member,
  household: Household,
  age: number,
  result: EligibilityResult,
  rule?: EligibilityRule
): number[] {
  const docReadinessRatio =
    result.docsRequired.length > 0 ? result.docsHeld.length / result.docsRequired.length : 1;
  const totalRuleConds = (rule?.all.length ?? 0) + (rule?.any?.length ? 1 : 0);
  const matchedReasonRatio =
    totalRuleConds > 0 ? Math.min(1, result.matchedReasons.length / totalRuleConds) : 1;
  const isMissingInfo = result.outcome === 'missing_info' ? 1 : 0;
  const isWidowedOrDeserted =
    member.maritalStatus === 'widowed' || member.maritalStatus === 'deserted' ? 1 : 0;

  const isLowInc = household.incomeBand === 'BPL' || household.incomeBand === 'LOW' ? 1 : 0;
  const isRural = household.areaType === 'rural' ? 1 : 0;
  const isScSt = member.casteCategory === 'SC' || member.casteCategory === 'ST' ? 1 : 0;
  const isPriorityRation =
    household.rationCardType === 'AAY' || household.rationCardType === 'PHH' ? 1 : 0;
  const isVulnerable =
    member.isBedridden ||
    member.disabilityPct >= 40 ||
    member.isPregnant ||
    isWidowedOrDeserted ||
    age >= 65
      ? 1
      : 0;
  const monthlyValueInr = result.scheme.monthlyValueInr;
  const urgency = rule?.urgency ?? 2;

  return [
    Math.max(0, age),
    member.monthlyIncome,
    household.landCents,
    member.disabilityPct,
    monthlyValueInr,
    urgency,
    docReadinessRatio,
    matchedReasonRatio,
    isMissingInfo,
    member.isBedridden ? 1 : 0,
    member.isPregnant ? 1 : 0,
    isWidowedOrDeserted,
    household.hasLpg ? 1 : 0,
    household.hasPmJaySecc ? 1 : 0,
    household.incomeBand === 'BPL' ? 1 : 0,
    household.incomeBand === 'LOW' ? 1 : 0,
    household.incomeBand === 'MIDDLE' ? 1 : 0,
    isRural,
    member.casteCategory === 'SC' ? 1 : 0,
    member.casteCategory === 'ST' ? 1 : 0,
    member.casteCategory === 'OBC' ? 1 : 0,
    isPriorityRation,
    isLowInc * isRural * isScSt,
    isLowInc * (1 - isRural),
    isVulnerable * (monthlyValueInr >= 1000 ? 1 : 0),
    (docReadinessRatio >= 0.5 ? 1 : 0) * (monthlyValueInr >= 1000 ? 1 : 0),
  ];
}

function buildDrivers(raw: number[]): string[] {
  const drivers: string[] = [];
  const monthlyVal = raw[4];
  const urgency = raw[5];
  const docRatio = raw[6];
  const isMissing = raw[8];
  const ixLowRuralScSt = raw[22];
  const ixVulnHigh = raw[24];
  const isBpl = raw[14];

  if (ixLowRuralScSt === 1) drivers.push('+ Priority interaction: Low-income × Rural × SC/ST');
  else if (isBpl === 1) drivers.push('+ BPL household priority weight');
  if (ixVulnHigh === 1) drivers.push('+ High-value support for vulnerable member');
  if (monthlyVal >= 1200) drivers.push(`+ High monthly benefit (₹${monthlyVal}/mo)`);
  if (docRatio >= 0.5) drivers.push(`+ Document readiness (${Math.round(docRatio * 100)}% held)`);
  else drivers.push('- Low document readiness (<50% held)');
  if (urgency === 3) drivers.push('+ High scheme urgency tier');
  if (isMissing === 1) drivers.push('- Missing household/member info penalty');

  return drivers.slice(0, 3);
}

/**
 * Runs Stage-2 Hybrid ML Ranking (Random Forest + Gradient Boosting + Neural Network)
 * strictly on schemes already evaluated by the Stage-1 deterministic Rules Engine.
 */
export function scoreWithHybridModel(
  member: Member,
  household: Household,
  age: number,
  result: EligibilityResult,
  rule?: EligibilityRule
): MlRankingInfo | undefined {
  // Policy invariant: ML never scores or promotes schemes that failed hard rules
  if (result.outcome === 'not_eligible') {
    return undefined;
  }

  const raw = extractRankerFeatures(member, household, age, result, rule);
  const scaled = standardize(raw);

  const rfProb = predictRF(scaled);
  const gbProb = predictGB(scaled);
  const nnProb = predictMLP(scaled);

  const { rf, gb, nn } = MODEL.ensembleWeights;
  const ensembleProb = rf * rfProb + gb * gbProb + nn * nnProb;

  return {
    ensemblePct: Math.round(ensembleProb * 100),
    rfPct: Math.round(rfProb * 100),
    gbPct: Math.round(gbProb * 100),
    nnPct: Math.round(nnProb * 100),
    drivers: buildDrivers(raw),
  };
}

export function getHybridModelMetadata() {
  return {
    modelName: MODEL.modelName,
    architecture: MODEL.architecture,
    trainedAt: MODEL.trainedAt,
    featureCount: MODEL.featureNames.length,
    metrics: MODEL.metrics,
    ensembleWeights: MODEL.ensembleWeights,
  };
}
