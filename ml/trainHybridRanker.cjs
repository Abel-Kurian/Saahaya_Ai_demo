/**
 * Trains the second-stage ranker: Random Forest + Gradient Boosting + a small neural network.
 *
 * The rules engine always decides eligibility first. This model only orders the schemes that passed.
 *
 * How the data is made (all of it is synthetic):
 *   1. Invent realistic people and households.
 *   2. Run the app's own rules engine on them, so training pairs are the pairs the app will really see.
 *   3. Simulate whether the household followed the scheme up. This is a coin toss weighted by a hidden
 *      preference formula, so even a perfect model cannot reach 100%.
 *   4. Split by person, never by row, so no one appears in both training and test.
 *
 * The scores show that the pipeline can learn a preference. They say nothing about real families until
 * the model is retrained on consented pilot data.
 *
 * Run with: npm run train-ml
 */

const fs = require('node:fs');
const path = require('node:path');
const build = path.join(__dirname, '..', '.build');
const { SCHEMES_CATALOG, DEFAULT_RULES } = require(path.join(build, 'data/schemesCatalog.js'));
const { evaluateRuleForMember, activeRuleFor } = require(path.join(build, 'engine/eligibilityEngine.js'));
const { extractFeatures, FEATURE_NAMES } = require(path.join(build, 'engine/rankerFeatures.js'));
const { HOLDABLE_DOCS } = require(path.join(build, 'engine/documents.js'));

// Fixed so that a rerun gives the same people and the same model.
const TODAY = '2026-12-29';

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

function sigmoid(x) {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}


// ---------------- Synthetic people, scored by the real rules engine ----------------
function makePerson(rng, i) {
  const pick = (xs) => xs[Math.floor(rng() * xs.length)];
  const chance = (p) => rng() < p;
  const incomeBand = rng() < 0.32 ? 'BPL' : rng() < 0.6 ? 'LOW' : rng() < 0.85 ? 'MIDDLE' : 'HIGH';
  const rationCardType =
    incomeBand === 'BPL' ? (chance(0.5) ? 'AAY' : 'PHH') : incomeBand === 'LOW' ? (chance(0.55) ? 'PHH' : 'BLUE') : chance(0.4) ? 'BLUE' : 'WHITE';
  const landless = chance(incomeBand === 'BPL' ? 0.45 : 0.12);
  const household = {
    id: `h${i}`,
    areaType: chance(0.7) ? 'rural' : 'urban',
    rationCardType,
    incomeBand,
    incomeUpTo1Lakh: incomeBand === 'BPL',
    landCents: chance(0.06) ? undefined : landless ? 0 : 1 + Math.floor(rng() * 60),
    houseType: incomeBand === 'BPL' ? pick(['homeless', 'kacha', 'semi_pucca']) : pick(['semi_pucca', 'pucca', 'pucca']),
    hasLpg: chance(0.05) ? undefined : !(incomeBand === 'BPL' && chance(0.45)),
    hasPmJaySecc: chance(0.08) ? undefined : chance(incomeBand === 'BPL' ? 0.75 : incomeBand === 'LOW' ? 0.4 : 0.05),
  };
  const age = Math.floor(rng() * 86);
  const gender = chance(0.55) ? 'female' : 'male';
  const adult = age >= 18;
  const isStudying = (age >= 5 && age < 18) || (age >= 18 && age < 24 && chance(0.6));
  const maritalStatus = !adult ? 'single' : age > 45 && chance(gender === 'female' ? 0.38 : 0.1) ? 'widowed' : chance(0.13) ? 'unmarried' : chance(0.04) ? 'deserted' : 'married';
  const disabilityPct = chance(0.12) ? 40 + 5 * Math.floor(rng() * 12) : 0;
  const isBedridden = (disabilityPct >= 70 && chance(0.4)) || (age > 72 && chance(0.12));
  const occupation = !adult ? (age >= 5 ? 'student' : 'none') : isStudying ? 'student' : chance(0.03) ? 'govt_employee' : pick(['farmer', 'agri_worker', 'unorganised', 'unemployed', gender === 'female' ? 'homemaker' : 'unorganised']);
  const isPregnant = gender === 'female' && age >= 19 && age <= 40 && chance(0.16);
  const unknown = (v, p = 0.08) => (chance(p) ? undefined : v);
  const member = {
    id: `p${i}`,
    householdId: household.id,
    dob: `${2026 - age}-06-15`,
    gender,
    maritalStatus,
    casteCategory: pick(['SC', 'ST', 'OBC', 'OBC', 'GENERAL']),
    occupation,
    monthlyIncome: unknown(!adult || ['homemaker', 'student', 'unemployed'].includes(occupation) ? 0 : incomeBand === 'BPL' ? 500 * Math.floor(rng() * 8) : incomeBand === 'LOW' ? 4000 + 500 * Math.floor(rng() * 16) : 15000 + 1000 * Math.floor(rng() * 25)),
    isTaxPayer: unknown(incomeBand === 'HIGH'),
    hasEpfEsi: unknown(occupation === 'govt_employee' || chance(0.1)),
    hasServicePension: unknown(age > 60 && chance(0.06)),
    onOtherPension: unknown(age > 50 && chance(0.25)),
    disabilityPct,
    isBedridden,
    carerName: isBedridden && chance(0.8) ? 'Carer' : undefined,
    isPregnant,
    livingChildrenCount: isPregnant ? unknown(Math.floor(rng() * 3)) : 0,
    institutionalDeliveryPlanned: isPregnant ? unknown(true) : false,
    isStudying,
    educationLevel: isStudying ? unknown(age < 16 ? 'school' : age < 18 ? 'higher_secondary' : 'degree') : undefined,
    documents: [],
  };
  const diligence = 0.15 + rng() * 0.75;
  member.documents = HOLDABLE_DOCS.filter((d) => chance(d.startsWith('Aadhaar') || d.startsWith('Ration') ? 0.92 : diligence)).map((type) => ({ type, source: 'seen', addedOn: TODAY }));
  return { member, household };
}

/** The hidden preference the model has to discover. The app never uses this formula. */
function followUpChance(member, household, result, rule) {
  const value = result.scheme.monthlyValueInr;
  const held = result.docsRequired.length ? result.docsHeld.length / result.docsRequired.length : 1;
  const missingDocs = result.docsRequired.length - result.docsHeld.length;
  const age = 2026 - Number(member.dob.slice(0, 4));
  const vulnerable = member.isBedridden || member.disabilityPct >= 40 || member.isPregnant || ['widowed', 'deserted'].includes(member.maritalStatus) || age >= 65;
  const poor = household.incomeBand === 'BPL';
  let u = -2.3 + 0.9 * Math.log(1 + value / 400) + 0.55 * (rule.urgency - 2);
  u += 1.5 * held * held - 0.35 * Math.max(0, missingDocs - 1);
  if (result.outcome === 'missing_info') u -= 1.1;
  if (vulnerable && value >= 1000) u += 0.8;
  if (vulnerable && rule.urgency === 3) u += 0.45;
  if (poor && value >= 1000) u += 0.5;
  if (missingDocs === 0) u += 0.6; // ready to submit today
  if (value >= 2500 && missingDocs >= 2) u -= 1.0; // big schemes stall on paperwork
  return sigmoid(u);
}

function makeGroups(count, seed) {
  const rng = createRng(seed);
  const groups = [];
  for (let i = 0; groups.length < count; i++) {
    const { member, household } = makePerson(rng, i);
    const rows = [];
    for (const scheme of SCHEMES_CATALOG) {
      const rule = activeRuleFor(scheme.id, DEFAULT_RULES, TODAY);
      if (!rule || scheme.availability !== 'open') continue;
      const result = evaluateRuleForMember(member, household, scheme, rule, { today: TODAY });
      if (result.outcome === 'not_eligible') continue;
      const p = followUpChance(member, household, result, rule);
      rows.push({ x: extractFeatures(member, household, result, rule, TODAY), p, y: rng() < p ? 1 : 0, baseline: result.score });
    }
    if (rows.length >= 2) groups.push(rows); // nothing to order with fewer
  }
  return groups;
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

// ---------------- Evaluation ----------------
function auc(scores, ys) {
  const order = scores.map((s, i) => [s, ys[i]]).sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && order[j][0] === order[i][0]) j++;
    const rank = (i + 1 + j) / 2; // ties share the average rank
    for (let k = i; k < j; k++) if (order[k][1]) rankSum += rank;
    i = j;
  }
  const pos = ys.reduce((a, b) => a + b, 0);
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * (ys.length - pos));
}

function logLoss(ps, ys) {
  return -ps.reduce((s, p, i) => s + Math.log(Math.min(1 - 1e-6, Math.max(1e-6, ys[i] ? p : 1 - p))), 0) / ps.length;
}

/** NDCG@3 for each person who followed up at least one scheme. */
function ndcgPerPerson(groups, score) {
  const gain = (rows) => rows.slice(0, 3).reduce((s, r, i) => s + r.y / Math.log2(i + 2), 0);
  return groups
    .filter((g) => g.some((r) => r.y))
    .map((g) => gain([...g].sort((a, b) => score(b) - score(a))) / gain([...g].sort((a, b) => b.y - a.y)));
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function report(groups, score, isProbability = true) {
  const rows = groups.flat();
  const ys = rows.map((r) => r.y);
  const scores = rows.map(score);
  const top = groups.map((g) => g.reduce((best, r) => (score(r) > score(best) ? r : best)).y);
  const round = (v, d = 3) => Number(v.toFixed(d));
  return {
    ndcg3: round(mean(ndcgPerPerson(groups, score))),
    top1: round(mean(top)),
    rocAuc: round(auc(scores, ys)),
    logLoss: isProbability ? round(logLoss(scores, ys)) : null,
  };
}

function main() {
  // The test group is large because the differences between orderings are small.
  const nTrain = 3000;
  const nVal = 1000;
  const groups = makeGroups(nTrain + nVal + 5000, 42026);
  const train = groups.slice(0, nTrain);
  const val = groups.slice(nTrain, nTrain + nVal);
  const test = groups.slice(nTrain + nVal);

  const scaler = fitScaler(train.flat().map((r) => r.x));
  for (const row of groups.flat()) [row.z] = transformX([row.x], scaler);
  const X = train.flat().map((r) => r.z);
  const y = train.flat().map((r) => r.y);
  console.log(`${train.length} people (${X.length} person-scheme pairs) to train, ${val.length} to tune, ${test.length} to test.`);

  const rng = createRng(98765);
  const rfTrees = trainRandomForest(X, y, 40, 7, rng);

  // Stop boosting and pick the network's training length where the tuning set says to, not by hand.
  const valRows = val.flat();
  const valY = valRows.map((r) => r.y);
  const boosted = trainGradientBoosting(X, y, 80, 0.08, 3);
  let bestGb = null;
  for (let n = 10; n <= 80; n += 10) {
    const gb = { ...boosted, trees: boosted.trees.slice(0, n) };
    const loss = logLoss(valRows.map((r) => predictGB(gb, r.z)), valY);
    if (!bestGb || loss < bestGb.loss) bestGb = { gb, loss, n };
  }
  let bestNn = null;
  for (const epochs of [6, 12, 24, 40]) {
    const nn = trainMLP(X, y, 12, epochs, 0.006, createRng(777));
    const loss = logLoss(valRows.map((r) => predictMLP(nn, r.z)), valY);
    if (!bestNn || loss < bestNn.loss) bestNn = { nn, loss, epochs };
  }
  const gbModel = bestGb.gb;
  const mlpModel = bestNn.nn;

  for (const row of [...valRows, ...test.flat()]) {
    row.rf = predictRF(rfTrees, row.z);
    row.gb = predictGB(gbModel, row.z);
    row.nn = predictMLP(mlpModel, row.z);
  }

  let weights = null;
  for (let a = 0; a <= 20; a++) {
    for (let b = 0; a + b <= 20; b++) {
      const w = { rf: a / 20, gb: b / 20, nn: Number((1 - a / 20 - b / 20).toFixed(2)) };
      const loss = logLoss(valRows.map((r) => w.rf * r.rf + w.gb * r.gb + w.nn * r.nn), valY);
      if (!weights || loss < weights.loss) weights = { ...w, loss };
    }
  }
  delete weights.loss;
  const ensemble = (r) => weights.rf * r.rf + weights.gb * r.gb + weights.nn * r.nn;

  const metrics = {
    rulesOrder: report(test, (r) => r.baseline, false),
    randomForest: report(test, (r) => r.rf),
    gradientBoosting: report(test, (r) => r.gb),
    neuralNetwork: report(test, (r) => r.nn),
    ensemble: report(test, ensemble),
    ceiling: report(test, (r) => r.p), // knows the hidden formula exactly
  };

  // Resample people to see whether the gain over the plain rules order is real or luck.
  const a = ndcgPerPerson(test, ensemble);
  const b = ndcgPerPerson(test, (r) => r.baseline);
  const diffs = a.map((v, i) => v - b[i]);
  const boot = createRng(31337);
  const means = Array.from({ length: 2000 }, () => mean(diffs.map(() => diffs[Math.floor(boot() * diffs.length)]))).sort((p, q) => p - q);
  const ensembleVsRules = {
    ndcg3Gain: Number(mean(diffs).toFixed(3)),
    low: Number(means[50].toFixed(3)),
    high: Number(means[1949].toFixed(3)),
  };

  console.table(metrics);
  console.log('Weights chosen on the tuning set:', weights, `| ${bestGb.n} boosting rounds, ${bestNn.epochs} epochs`);
  console.log('Gain over rules order (NDCG@3, 95% interval):', ensembleVsRules);

  const artifact = {
    modelName: 'Sahaaya Ranker v2',
    trainedAt: TODAY,
    featureNames: FEATURE_NAMES,
    scaler: { means: scaler.means.map((v) => Number(v.toFixed(5))), stds: scaler.stds.map((v) => Number(v.toFixed(5))) },
    ensembleWeights: weights,
    data: { source: 'synthetic', trainPeople: train.length, validationPeople: val.length, testPeople: test.length, testPairs: test.flat().length },
    metrics,
    ensembleVsRules,
    rfTrees,
    gbModel,
    mlpModel,
  };
  const outPath = path.join(__dirname, '..', 'src', 'engine', 'hybridRankerModel.json');
  fs.writeFileSync(outPath, JSON.stringify(artifact));
  console.log(`Saved ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(0)} KB)`);
}

main();
