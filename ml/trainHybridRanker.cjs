/**
 * Sahaaya AI — Hybrid ML Scheme Ranking Trainer (Slide 14 Architecture)
 *
 * Implements the 3-model Hybrid Ensemble from Literature Survey [3]:
 *   1. Random Forest (Bootstrap CART Trees)
 *   2. Gradient Boosted Trees (Log-Loss Friedman GBDT)
 *   3. Neural Network (2-Layer MLP with ReLU + Sigmoid, trained via Adam)
 *
 * Stage 1 (Deterministic Rules Engine) ALWAYS filters eligibility first.
 * Stage 2 (This Hybrid ML Ranker) ranks eligible / missing-info schemes by
 * household uptake urgency & benefit relevance using one-hot, scaled, and
 * income x region x caste interaction features.
 */

const fs = require('node:fs');
const path = require('node:path');

// Deterministic PRNG (Mulberry32) for reproducible synthetic training & evaluation
function createRng(seed = 202612) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FEATURE_NAMES = [
  'age',
  'monthlyIncome',
  'landCents',
  'disabilityPct',
  'monthlyValueInr',
  'urgency',
  'docReadinessRatio',
  'matchedReasonRatio',
  'isMissingInfo',
  'isBedridden',
  'isPregnant',
  'isWidowedOrDeserted',
  'hasLpg',
  'hasPmJaySecc',
  'income_BPL',
  'income_LOW',
  'income_MIDDLE',
  'area_rural',
  'caste_SC',
  'caste_ST',
  'caste_OBC',
  'ration_priority_AAY_PHH',
  // Slide 14 explicit interaction features: income x region x caste & readiness
  'ix_lowIncome_rural_scSt',
  'ix_lowIncome_urban',
  'ix_vulnerable_highBenefit',
  'ix_docReady_highBenefit',
];

function sigmoid(x) {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function generateSyntheticDataset(nSamples = 3600) {
  const rng = createRng(42026);
  const incomeBands = ['BPL', 'LOW', 'MIDDLE', 'HIGH'];
  const areas = ['rural', 'urban'];
  const castes = ['SC', 'ST', 'OBC', 'GENERAL'];
  const rations = ['AAY', 'PHH', 'BLUE', 'WHITE'];

  const rows = [];
  for (let i = 0; i < nSamples; i++) {
    const age = Math.floor(rng() * 85);
    const incomeBand = incomeBands[Math.floor(rng() * 3.3)]; // mostly BPL/LOW/MIDDLE
    const monthlyIncome =
      incomeBand === 'BPL'
        ? Math.floor(rng() * 3000)
        : incomeBand === 'LOW'
        ? 3000 + Math.floor(rng() * 9000)
        : 12000 + Math.floor(rng() * 20000);
    const areaType = areas[rng() < 0.72 ? 0 : 1];
    const caste = castes[Math.floor(rng() * castes.length)];
    const ration =
      incomeBand === 'BPL'
        ? rng() < 0.5
          ? 'AAY'
          : 'PHH'
        : incomeBand === 'LOW'
        ? rng() < 0.6
          ? 'PHH'
          : 'BLUE'
        : 'WHITE';
    const landCents = rng() < 0.35 ? 0 : Math.floor(rng() * 60);
    const disabilityPct = rng() < 0.14 ? 40 + Math.floor(rng() * 55) : 0;
    const isBedridden = disabilityPct >= 70 && rng() < 0.5 ? 1 : 0;
    const isPregnant = age >= 19 && age <= 38 && rng() < 0.15 ? 1 : 0;
    const isWidowedOrDeserted = age >= 35 && rng() < 0.22 ? 1 : 0;
    const hasLpg = incomeBand === 'BPL' && rng() < 0.45 ? 0 : 1;
    const hasPmJaySecc = incomeBand === 'BPL' || ration === 'PHH' ? (rng() < 0.8 ? 1 : 0) : 0;

    // Candidate scheme properties (filtered by Stage 1 rules as eligible or missing_info)
    const monthlyValueInr = [400, 500, 600, 833, 1000, 1200, 1600, 3000][Math.floor(rng() * 8)];
    const urgency = [1, 2, 3][Math.floor(rng() * 3)];
    const docReadinessRatio = Math.round(rng() * 4) / 4; // 0, 0.25, 0.5, 0.75, 1.0
    const matchedReasonRatio = 0.5 + rng() * 0.5;
    const isMissingInfo = rng() < 0.18 ? 1 : 0;

    const isLowInc = incomeBand === 'BPL' || incomeBand === 'LOW' ? 1 : 0;
    const isRural = areaType === 'rural' ? 1 : 0;
    const isScSt = caste === 'SC' || caste === 'ST' ? 1 : 0;
    const isPriorityRation = ration === 'AAY' || ration === 'PHH' ? 1 : 0;
    const isVulnerable =
      isBedridden || disabilityPct >= 40 || isPregnant || isWidowedOrDeserted || age >= 65 ? 1 : 0;

    const x = [
      age,
      monthlyIncome,
      landCents,
      disabilityPct,
      monthlyValueInr,
      urgency,
      docReadinessRatio,
      matchedReasonRatio,
      isMissingInfo,
      isBedridden,
      isPregnant,
      isWidowedOrDeserted,
      hasLpg,
      hasPmJaySecc,
      incomeBand === 'BPL' ? 1 : 0,
      incomeBand === 'LOW' ? 1 : 0,
      incomeBand === 'MIDDLE' ? 1 : 0,
      isRural,
      caste === 'SC' ? 1 : 0,
      caste === 'ST' ? 1 : 0,
      caste === 'OBC' ? 1 : 0,
      isPriorityRation,
      isLowInc * isRural * isScSt,
      isLowInc * (1 - isRural),
      isVulnerable * (monthlyValueInr >= 1000 ? 1 : 0),
      (docReadinessRatio >= 0.5 ? 1 : 0) * (monthlyValueInr >= 1000 ? 1 : 0),
    ];

    // Ground-truth latent priority / uptake utility model (non-linear + interaction terms)
    const latent =
      -2.55 +
      0.85 * (monthlyValueInr >= 1200 ? 1 : 0) +
      0.45 * (monthlyValueInr / 1500) +
      0.65 * (urgency - 1.5) +
      1.15 * docReadinessRatio +
      0.65 * matchedReasonRatio -
      1.35 * isMissingInfo +
      0.75 * (incomeBand === 'BPL' ? 1 : 0) +
      0.35 * (incomeBand === 'LOW' ? 1 : 0) +
      0.85 * (isLowInc * isRural * isScSt) +
      0.65 * (isVulnerable * (monthlyValueInr >= 1000 ? 1 : 0)) +
      0.55 * ((docReadinessRatio >= 0.5 ? 1 : 0) * (monthlyValueInr >= 1000 ? 1 : 0)) +
      0.35 * isPriorityRation +
      0.4 * (age >= 60 ? 1 : 0) -
      0.25 * (landCents > 25 ? 1 : 0) +
      (rng() - 0.5) * 0.55; // realistic field noise

    const prob = sigmoid(latent);
    const label = prob >= 0.5 ? 1 : 0;
    rows.push({ x, y: label, monthlyValueInr, urgency, isMissingInfo });
  }
  return rows;
}

// Compute z-score standardization params from training split only
function fitScaler(X) {
  const d = X[0].length;
  const means = new Array(d).fill(0);
  const stds = new Array(d).fill(0);
  for (const row of X) {
    for (let j = 0; j < d; j++) means[j] += row[j];
  }
  for (let j = 0; j < d; j++) means[j] /= X.length;
  for (const row of X) {
    for (let j = 0; j < d; j++) {
      const diff = row[j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < d; j++) {
    stds[j] = Math.sqrt(stds[j] / X.length) || 1;
  }
  return { means, stds };
}

function transformX(X, scaler) {
  return X.map((row) => row.map((val, j) => (val - scaler.means[j]) / scaler.stds[j]));
}

// ---------------- 1. Random Forest (CART Gini Trees) ----------------
function giniImpurity(ys) {
  if (ys.length === 0) return 0;
  let ones = 0;
  for (const y of ys) ones += y;
  const p = ones / ys.length;
  return 2 * p * (1 - p);
}

function buildCartTree(X, ys, depth, maxDepth, minSamplesSplit, maxFeatures, rng) {
  const ones = ys.reduce((a, b) => a + b, 0);
  const prob = ys.length > 0 ? ones / ys.length : 0.5;
  if (depth >= maxDepth || ys.length < minSamplesSplit || ones === 0 || ones === ys.length) {
    return { leaf: true, value: Number(prob.toFixed(4)) };
  }

  const d = X[0].length;
  const featIdx = [];
  const pool = Array.from({ length: d }, (_, i) => i);
  for (let k = 0; k < maxFeatures && pool.length > 0; k++) {
    const pick = Math.floor(rng() * pool.length);
    featIdx.push(pool.splice(pick, 1)[0]);
  }

  let bestGain = 0;
  let bestFeat = -1;
  let bestThresh = 0;
  const parentImpurity = giniImpurity(ys);

  for (const f of featIdx) {
    const uniq = Array.from(new Set(X.map((r) => r[f]))).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(uniq.length / 16));
    for (let i = 0; i < uniq.length - 1; i += step) {
      const thresh = (uniq[i] + uniq[i + 1]) / 2;
      const leftY = [];
      const rightY = [];
      for (let r = 0; r < X.length; r++) {
        if (X[r][f] <= thresh) leftY.push(ys[r]);
        else rightY.push(ys[r]);
      }
      if (leftY.length < 4 || rightY.length < 4) continue;
      const weighted =
        (leftY.length / ys.length) * giniImpurity(leftY) +
        (rightY.length / ys.length) * giniImpurity(rightY);
      const gain = parentImpurity - weighted;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = f;
        bestThresh = thresh;
      }
    }
  }

  if (bestFeat === -1) {
    return { leaf: true, value: Number(prob.toFixed(4)) };
  }

  const leftX = [];
  const leftY = [];
  const rightX = [];
  const rightY = [];
  for (let r = 0; r < X.length; r++) {
    if (X[r][bestFeat] <= bestThresh) {
      leftX.push(X[r]);
      leftY.push(ys[r]);
    } else {
      rightX.push(X[r]);
      rightY.push(ys[r]);
    }
  }

  return {
    leaf: false,
    f: bestFeat,
    t: Number(bestThresh.toFixed(4)),
    l: buildCartTree(leftX, leftY, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng),
    r: buildCartTree(rightX, rightY, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng),
  };
}

function evalTree(tree, x) {
  let node = tree;
  while (!node.leaf) {
    node = x[node.f] <= node.t ? node.l : node.r;
  }
  return node.value;
}

function trainRandomForest(X, ys, nTrees = 16, maxDepth = 6, rng) {
  const trees = [];
  const n = X.length;
  const maxFeatures = Math.max(4, Math.floor(Math.sqrt(X[0].length)));
  for (let t = 0; t < nTrees; t++) {
    const bootX = [];
    const bootY = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rng() * n);
      bootX.push(X[idx]);
      bootY.push(ys[idx]);
    }
    trees.push(buildCartTree(bootX, bootY, 0, maxDepth, 12, maxFeatures, rng));
  }
  return trees;
}

function predictRF(trees, x) {
  let sum = 0;
  for (const t of trees) sum += evalTree(t, x);
  return sum / trees.length;
}

// ---------------- 2. Gradient Boosting (Newton-Raphson Log-Loss Trees) ----------------
function buildRegressionTree(X, residuals, hessians, depth, maxDepth, minSamplesSplit) {
  let rSum = 0;
  let hSum = 0;
  for (let i = 0; i < residuals.length; i++) {
    rSum += residuals[i];
    hSum += hessians[i];
  }
  const leafVal = rSum / (hSum + 1.0); // L2-regularized Newton step
  if (depth >= maxDepth || residuals.length < minSamplesSplit) {
    return { leaf: true, value: Number(leafVal.toFixed(4)) };
  }

  const d = X[0].length;
  let bestGain = 0;
  let bestFeat = -1;
  let bestThresh = 0;
  const parentScore = (rSum * rSum) / (hSum + 1.0);

  for (let f = 0; f < d; f++) {
    const uniq = Array.from(new Set(X.map((r) => r[f]))).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(uniq.length / 16));
    for (let i = 0; i < uniq.length - 1; i += step) {
      const thresh = (uniq[i] + uniq[i + 1]) / 2;
      let lR = 0, lH = 0, lCnt = 0;
      let rR = 0, rH = 0, rCnt = 0;
      for (let r = 0; r < X.length; r++) {
        if (X[r][f] <= thresh) {
          lR += residuals[r];
          lH += hessians[r];
          lCnt++;
        } else {
          rR += residuals[r];
          rH += hessians[r];
          rCnt++;
        }
      }
      if (lCnt < 8 || rCnt < 8) continue;
      const gain = (lR * lR) / (lH + 1.0) + (rR * rR) / (rH + 1.0) - parentScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = f;
        bestThresh = thresh;
      }
    }
  }

  if (bestFeat === -1) {
    return { leaf: true, value: Number(leafVal.toFixed(4)) };
  }

  const leftX = [], leftR = [], leftH = [];
  const rightX = [], rightR = [], rightH = [];
  for (let r = 0; r < X.length; r++) {
    if (X[r][bestFeat] <= bestThresh) {
      leftX.push(X[r]);
      leftR.push(residuals[r]);
      leftH.push(hessians[r]);
    } else {
      rightX.push(X[r]);
      rightR.push(residuals[r]);
      rightH.push(hessians[r]);
    }
  }

  return {
    leaf: false,
    f: bestFeat,
    t: Number(bestThresh.toFixed(4)),
    l: buildRegressionTree(leftX, leftR, leftH, depth + 1, maxDepth, minSamplesSplit),
    r: buildRegressionTree(rightX, rightR, rightH, depth + 1, maxDepth, minSamplesSplit),
  };
}

function trainGradientBoosting(X, ys, nEstimators = 30, learningRate = 0.15, maxDepth = 3) {
  const posRate = ys.reduce((a, b) => a + b, 0) / ys.length;
  const initLogOdds = Math.log(posRate / (1 - posRate));
  const preds = new Array(X.length).fill(initLogOdds);
  const trees = [];

  for (let m = 0; m < nEstimators; m++) {
    const residuals = new Array(X.length);
    const hessians = new Array(X.length);
    for (let i = 0; i < X.length; i++) {
      const p = sigmoid(preds[i]);
      residuals[i] = ys[i] - p;
      hessians[i] = Math.max(1e-4, p * (1 - p));
    }
    const tree = buildRegressionTree(X, residuals, hessians, 0, maxDepth, 16);
    trees.push(tree);
    for (let i = 0; i < X.length; i++) {
      preds[i] += learningRate * evalTree(tree, X[i]);
    }
  }

  return { initLogOdds: Number(initLogOdds.toFixed(4)), learningRate, trees };
}

function predictGB(gb, x) {
  let logOdds = gb.initLogOdds;
  for (const t of gb.trees) {
    logOdds += gb.learningRate * evalTree(t, x);
  }
  return sigmoid(logOdds);
}

// ---------------- 3. Neural Network (2-Layer ReLU MLP with Adam) ----------------
function trainMLP(X, ys, hiddenSize = 16, epochs = 65, lr = 0.015, rng) {
  const d = X[0].length;
  const scale1 = Math.sqrt(2 / d);
  const W1 = Array.from({ length: hiddenSize }, () =>
    Array.from({ length: d }, () => (rng() * 2 - 1) * scale1)
  );
  const b1 = new Array(hiddenSize).fill(0);
  const scale2 = Math.sqrt(1 / hiddenSize);
  const W2 = Array.from({ length: hiddenSize }, () => (rng() * 2 - 1) * scale2);
  let b2 = 0;

  // Adam state
  const mW1 = W1.map((r) => r.map(() => 0));
  const vW1 = W1.map((r) => r.map(() => 0));
  const mb1 = new Array(hiddenSize).fill(0);
  const vb1 = new Array(hiddenSize).fill(0);
  const mW2 = new Array(hiddenSize).fill(0);
  const vW2 = new Array(hiddenSize).fill(0);
  let mb2 = 0;
  let vb2 = 0;
  let step = 0;

  const batchSize = 64;
  const l2 = 0.0008;
  const indices = Array.from({ length: X.length }, (_, i) => i);

  for (let ep = 0; ep < epochs; ep++) {
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    for (let start = 0; start < indices.length; start += batchSize) {
      const end = Math.min(indices.length, start + batchSize);
      const bs = end - start;
      step++;

      const gW1 = W1.map((r) => r.map(() => 0));
      const gb1 = new Array(hiddenSize).fill(0);
      const gW2 = new Array(hiddenSize).fill(0);
      let gb2 = 0;

      for (let k = start; k < end; k++) {
        const idx = indices[k];
        const x = X[idx];
        const y = ys[idx];

        // Forward
        const z1 = new Array(hiddenSize);
        const a1 = new Array(hiddenSize);
        for (let h = 0; h < hiddenSize; h++) {
          let s = b1[h];
          for (let j = 0; j < d; j++) s += W1[h][j] * x[j];
          z1[h] = s;
          a1[h] = s > 0 ? s : 0;
        }
        let z2 = b2;
        for (let h = 0; h < hiddenSize; h++) z2 += W2[h] * a1[h];
        const p = sigmoid(z2);

        // Backward (binary cross entropy + sigmoid gradient is simply p - y)
        const dz2 = p - y;
        gb2 += dz2;
        for (let h = 0; h < hiddenSize; h++) {
          gW2[h] += dz2 * a1[h];
          if (z1[h] > 0) {
            const dz1 = dz2 * W2[h];
            gb1[h] += dz1;
            for (let j = 0; j < d; j++) gW1[h][j] += dz1 * x[j];
          }
        }
      }

      const b1c = 1 - Math.pow(0.9, step);
      const b2c = 1 - Math.pow(0.999, step);

      mb2 = 0.9 * mb2 + 0.1 * (gb2 / bs);
      vb2 = 0.999 * vb2 + 0.001 * Math.pow(gb2 / bs, 2);
      b2 -= (lr * (mb2 / b1c)) / (Math.sqrt(vb2 / b2c) + 1e-8);

      for (let h = 0; h < hiddenSize; h++) {
        const gw2 = gW2[h] / bs + l2 * W2[h];
        mW2[h] = 0.9 * mW2[h] + 0.1 * gw2;
        vW2[h] = 0.999 * vW2[h] + 0.001 * gw2 * gw2;
        W2[h] -= (lr * (mW2[h] / b1c)) / (Math.sqrt(vW2[h] / b2c) + 1e-8);

        const gbh = gb1[h] / bs;
        mb1[h] = 0.9 * mb1[h] + 0.1 * gbh;
        vb1[h] = 0.999 * vb1[h] + 0.001 * gbh * gbh;
        b1[h] -= (lr * (mb1[h] / b1c)) / (Math.sqrt(vb1[h] / b2c) + 1e-8);

        for (let j = 0; j < d; j++) {
          const gw1 = gW1[h][j] / bs + l2 * W1[h][j];
          mW1[h][j] = 0.9 * mW1[h][j] + 0.1 * gw1;
          vW1[h][j] = 0.999 * vW1[h][j] + 0.001 * gw1 * gw1;
          W1[h][j] -= (lr * (mW1[h][j] / b1c)) / (Math.sqrt(vW1[h][j] / b2c) + 1e-8);
        }
      }
    }
  }

  return {
    W1: W1.map((r) => r.map((v) => Number(v.toFixed(4)))),
    b1: b1.map((v) => Number(v.toFixed(4))),
    W2: W2.map((v) => Number(v.toFixed(4))),
    b2: Number(b2.toFixed(4)),
  };
}

function predictMLP(mlp, x) {
  const hiddenSize = mlp.b1.length;
  let z2 = mlp.b2;
  for (let h = 0; h < hiddenSize; h++) {
    let s = mlp.b1[h];
    for (let j = 0; j < x.length; j++) s += mlp.W1[h][j] * x[j];
    const a1 = s > 0 ? s : 0;
    z2 += mlp.W2[h] * a1;
  }
  return sigmoid(z2);
}

// ---------------- Evaluation Metrics ----------------
function computeMetrics(probs, ys) {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (let i = 0; i < ys.length; i++) {
    const pred = probs[i] >= 0.5 ? 1 : 0;
    if (pred === 1 && ys[i] === 1) tp++;
    else if (pred === 1 && ys[i] === 0) fp++;
    else if (pred === 0 && ys[i] === 0) tn++;
    else fn++;
  }
  const accuracy = (tp + tn) / ys.length;
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-9, precision + recall);

  // ROC-AUC via trapezoidal rule
  const pairs = probs.map((p, i) => ({ p, y: ys[i] })).sort((a, b) => b.p - a.p);
  const posTotal = ys.filter((y) => y === 1).length || 1;
  const negTotal = ys.length - posTotal || 1;
  let tpCum = 0, fpCum = 0, prevTpr = 0, prevFpr = 0, auc = 0;
  for (const item of pairs) {
    if (item.y === 1) tpCum++;
    else fpCum++;
    const tpr = tpCum / posTotal;
    const fpr = fpCum / negTotal;
    auc += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
    prevTpr = tpr;
    prevFpr = fpr;
  }

  return {
    accuracy: Number((accuracy * 100).toFixed(2)),
    precision: Number((precision * 100).toFixed(2)),
    recall: Number((recall * 100).toFixed(2)),
    f1: Number((f1 * 100).toFixed(2)),
    rocAuc: Number(auc.toFixed(4)),
  };
}

function main() {
  const rng = createRng(98765);
  const dataset = generateSyntheticDataset(3600);
  const splitIdx = Math.floor(dataset.length * 0.8);
  const trainRows = dataset.slice(0, splitIdx);
  const testRows = dataset.slice(splitIdx);

  const rawTrainX = trainRows.map((r) => r.x);
  const trainY = trainRows.map((r) => r.y);
  const rawTestX = testRows.map((r) => r.x);
  const testY = testRows.map((r) => r.y);

  const scaler = fitScaler(rawTrainX);
  const trainX = transformX(rawTrainX, scaler);
  const testX = transformX(rawTestX, scaler);

  console.log(`Training Hybrid ML Ranker on ${trainX.length} samples, testing on ${testX.length} held-out samples...`);

  const rfTrees = trainRandomForest(trainX, trainY, 20, 7, rng);
  const gbModel = trainGradientBoosting(trainX, trainY, 30, 0.16, 3);
  const mlpModel = trainMLP(trainX, trainY, 16, 75, 0.015, rng);

  // Rules-only baseline (heuristic benefit + urgency + not missing)
  const rulesBaselineProbs = testRows.map((r) =>
    r.isMissingInfo === 0 && r.monthlyValueInr >= 1000 && r.urgency >= 2 ? 0.75 : 0.35
  );
  const rfProbs = testX.map((x) => predictRF(rfTrees, x));
  const gbProbs = testX.map((x) => predictGB(gbModel, x));
  const nnProbs = testX.map((x) => predictMLP(mlpModel, x));

  const weights = { rf: 0.3, gb: 0.35, nn: 0.35 };
  const ensembleProbs = testX.map(
    (_, i) => weights.rf * rfProbs[i] + weights.gb * gbProbs[i] + weights.nn * nnProbs[i]
  );

  const metrics = {
    trainSamples: trainX.length,
    testSamples: testX.length,
    rulesBaseline: computeMetrics(rulesBaselineProbs, testY),
    randomForest: computeMetrics(rfProbs, testY),
    gradientBoosting: computeMetrics(gbProbs, testY),
    neuralNetwork: computeMetrics(nnProbs, testY),
    hybridEnsemble: computeMetrics(ensembleProbs, testY),
  };

  console.log('Evaluation Metrics (Held-Out Test Set):');
  console.table({
    'Rules-Only Baseline': metrics.rulesBaseline,
    'Random Forest (20 trees)': metrics.randomForest,
    'Gradient Boosting (30 trees)': metrics.gradientBoosting,
    'Neural Network (MLP-16)': metrics.neuralNetwork,
    'Hybrid Ensemble (RF+GB+NN)': metrics.hybridEnsemble,
  });

  const artifact = {
    modelName: 'Sahaaya-Hybrid-Ranker-v1',
    architecture: 'Two-Stage: Deterministic Rules Filter + RF+GB+MLP Hybrid Ensemble',
    trainedAt: new Date().toISOString(),
    featureNames: FEATURE_NAMES,
    scaler: {
      means: scaler.means.map((v) => Number(v.toFixed(5))),
      stds: scaler.stds.map((v) => Number(v.toFixed(5))),
    },
    ensembleWeights: weights,
    metrics,
    rfTrees,
    gbModel,
    mlpModel,
  };

  const outPath = path.join(__dirname, '..', 'src', 'engine', 'hybridRankerModel.json');
  fs.writeFileSync(outPath, JSON.stringify(artifact));
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Saved trained hybrid model weights to ${outPath} (${kb} KB)`);
}

main();
