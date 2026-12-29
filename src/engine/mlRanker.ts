import { EligibilityResult, EligibilityRule, Household, Member, MlRankingInfo, RankFactor } from '../types/models';
import modelArtifact from './hybridRankerModel.json';
import { extractFeatures, FACTOR_FEATURES, FEATURE_NAMES } from './rankerFeatures';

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

export interface ModelMetrics {
  /** Quality of the top three suggestions, 0 to 1. */
  ndcg3: number;
  /** How often the first suggestion was one the household followed up. */
  top1: number;
  rocAuc: number;
  logLoss: number | null;
}

interface HybridModelArtifact {
  modelName: string;
  trainedAt: string;
  featureNames: string[];
  scaler: { means: number[]; stds: number[] };
  ensembleWeights: { rf: number; gb: number; nn: number };
  data: { source: string; trainPeople: number; validationPeople: number; testPeople: number; testPairs: number };
  metrics: Record<'rulesOrder' | 'randomForest' | 'gradientBoosting' | 'neuralNetwork' | 'ensemble' | 'ceiling', ModelMetrics>;
  ensembleVsRules: { ndcg3Gain: number; low: number; high: number };
  rfTrees: TreeNode[];
  gbModel: { initLogOdds: number; learningRate: number; trees: TreeNode[] };
  mlpModel: { W1: number[][]; b1: number[]; W2: number[]; b2: number };
}

const MODEL = modelArtifact as unknown as HybridModelArtifact;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, x))));

function evalTree(tree: TreeNode, x: number[]): number {
  let node = tree;
  while (!node.leaf) node = x[node.f] <= node.t ? node.l : node.r;
  return node.value;
}

/** `inUse` skips models with no weight. The explanation asks seven times over, so that work adds up. */
function predict(raw: number[], inUse = false) {
  const { means, stds } = MODEL.scaler;
  const x = raw.map((v, j) => (v - means[j]) / (stds[j] || 1));

  const w = MODEL.ensembleWeights;
  const rf = inUse && w.rf === 0 ? 0 : MODEL.rfTrees.reduce((s, t) => s + evalTree(t, x), 0) / MODEL.rfTrees.length;

  const { initLogOdds, learningRate, trees } = MODEL.gbModel;
  const gb = sigmoid(trees.reduce((s, t) => s + learningRate * evalTree(t, x), initLogOdds));

  const { W1, b1, W2, b2 } = MODEL.mlpModel;
  const nn = sigmoid(
    W1.reduce((sum, row, h) => sum + W2[h] * Math.max(0, row.reduce((s, w, j) => s + w * x[j], b1[h])), b2)
  );

  return { rf, gb, nn, ensemble: w.rf * rf + w.gb * gb + w.nn * nn };
}

const FACTOR_INDEX = Object.entries(FACTOR_FEATURES).map(([factor, names]) => ({
  factor: factor as RankFactor['factor'],
  index: names.map((n) => FEATURE_NAMES.indexOf(n)),
}));

/** Swaps each factor for its average and measures how far the score moves. This is what the model did, not a script. */
function explain(raw: number[], full: number): RankFactor[] {
  return FACTOR_INDEX.map(({ factor, index }) => {
    const neutral = [...raw];
    for (const j of index) neutral[j] = MODEL.scaler.means[j];
    return { factor, points: Math.round((full - predict(neutral, true).ensemble) * 100) };
  })
    .filter((f) => Math.abs(f.points) >= 2)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    .slice(0, 3);
}

/**
 * Second stage: orders schemes that already passed the rules. A scheme the rules turned down is never
 * scored, so the model cannot promote it.
 */
export function scoreWithHybridModel(
  member: Member,
  household: Household,
  result: EligibilityResult,
  rule: EligibilityRule,
  today: string
): MlRankingInfo | undefined {
  if (result.outcome === 'not_eligible') return undefined;
  const raw = extractFeatures(member, household, result, rule, today);
  const p = predict(raw);
  const pct = (v: number) => Math.round(v * 100);
  return {
    ensemblePct: pct(p.ensemble),
    rfPct: pct(p.rf),
    gbPct: pct(p.gb),
    nnPct: pct(p.nn),
    factors: explain(raw, p.ensemble),
  };
}

export function getHybridModelMetadata() {
  const { modelName, trainedAt, featureNames, ensembleWeights, data, metrics, ensembleVsRules } = MODEL;
  return { modelName, trainedAt, featureCount: featureNames.length, ensembleWeights, data, metrics, ensembleVsRules };
}
