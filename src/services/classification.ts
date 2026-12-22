/**
 * Binary logistic regression trained in the browser on uploaded rows.
 * Metrics are measured on a held-out test split (never on training rows).
 */

export interface TrainedClassifier {
  accuracy: number;
  precision_score: number;
  recall: number;
  f1_score: number;
  confusion_matrix: {
    true_positive: number;
    false_positive: number;
    true_negative: number;
    false_negative: number;
    positive_label: string;
    negative_label: string;
    train_rows: number;
    test_rows: number;
    /** Accuracy of always predicting the most common class, on the test rows. */
    baseline_accuracy: number;
  };
  feature_importance: Array<{ feature: string; importance: number; rank: number; direction: 'raises' | 'lowers' | 'mixed' }>;
  evaluated_rows: number;
  target_distribution: Array<{ label: string; count: number }>;
}

const MIN_ROWS = 20;
const TEST_SHARE = 0.3;
const MAX_CATEGORIES = 10;

const label = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Small deterministic PRNG so the same data always gives the same split. */
function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Column = { feature: string; kind: 'numeric'; mean: number } | { feature: string; kind: 'category'; value: string };

export function trainLogisticRegression(rows: Record<string, unknown>[], target: string, features: string[]): TrainedClassifier {
  const usable = rows.filter((r) => label(r[target]) !== '');
  if (usable.length < MIN_ROWS) {
    throw new Error(`Need at least ${MIN_ROWS} rows with a value in "${target}" (found ${usable.length}).`);
  }

  // Target: two classes. With more than two values, the most common value is
  // predicted against all others.
  const counts = new Map<string, number>();
  usable.forEach((r) => counts.set(label(r[target]), (counts.get(label(r[target])) ?? 0) + 1));
  const distribution = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (distribution.length < 2) throw new Error(`"${target}" has only one value, so there is nothing to predict.`);
  let positive: string;
  let negative: string;
  if (distribution.length === 2) {
    // The less common class is usually the one worth catching.
    positive = distribution[1][0];
    negative = distribution[0][0];
  } else {
    positive = distribution[0][0];
    negative = `not ${positive}`;
  }
  const y = usable.map((r) => (label(r[target]) === positive ? 1 : 0));

  // Encode features: numeric (mean-imputed) or one-hot for categorical.
  const columns: Column[] = [];
  for (const feature of features.filter((f) => f !== target)) {
    const values = usable.map((r) => r[feature]);
    const numeric = values.map(num).filter((v): v is number => v !== null);
    if (numeric.length >= values.length * 0.6) {
      columns.push({ feature, kind: 'numeric', mean: numeric.reduce((s, v) => s + v, 0) / numeric.length });
    } else {
      const catCounts = new Map<string, number>();
      values.forEach((v) => { const k = label(v); if (k) catCounts.set(k, (catCounts.get(k) ?? 0) + 1); });
      [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_CATEGORIES)
        .forEach(([value]) => columns.push({ feature, kind: 'category', value }));
    }
  }
  if (!columns.length) throw new Error('None of the selected features could be used.');

  const X = usable.map((r) => columns.map((c) => {
    if (c.kind === 'numeric') return num(r[c.feature]) ?? c.mean;
    return label(r[c.feature]) === c.value ? 1 : 0;
  }));

  // Stratified 70/30 split.
  const rand = seededRandom(usable.length * 7919 + columns.length);
  const byClass = [0, 1].map((cls) => shuffle(y.map((v, i) => (v === cls ? i : -1)).filter((i) => i >= 0), rand));
  const testIdx = new Set<number>();
  byClass.forEach((idx) => idx.slice(0, Math.max(1, Math.round(idx.length * TEST_SHARE))).forEach((i) => testIdx.add(i)));
  const train = y.map((_, i) => i).filter((i) => !testIdx.has(i));
  const test = [...testIdx];
  if (byClass.some((idx) => idx.length < 2)) {
    throw new Error(`Each class needs at least 2 rows (counts: ${positive} ${byClass[1].length}, ${negative} ${byClass[0].length}).`);
  }

  // Standardize with training statistics.
  const p = columns.length;
  const means = Array.from({ length: p }, (_, j) => train.reduce((s, i) => s + X[i][j], 0) / train.length);
  const sds = Array.from({ length: p }, (_, j) => {
    const v = train.reduce((s, i) => s + (X[i][j] - means[j]) ** 2, 0) / train.length;
    return Math.sqrt(v) || 1;
  });
  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / sds[j]));

  // Batch gradient descent with light L2 regularization.
  const w = new Array(p).fill(0);
  let b = Math.log((train.filter((i) => y[i] === 1).length + 0.5) / (train.filter((i) => y[i] === 0).length + 0.5));
  const lr = 0.1;
  const lambda = 0.01;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
  for (let iter = 0; iter < 800; iter++) {
    const gw = new Array(p).fill(0);
    let gb = 0;
    for (const i of train) {
      const err = sigmoid(b + Z[i].reduce((s, v, j) => s + v * w[j], 0)) - y[i];
      gb += err;
      for (let j = 0; j < p; j++) gw[j] += err * Z[i][j];
    }
    b -= (lr * gb) / train.length;
    for (let j = 0; j < p; j++) w[j] -= lr * (gw[j] / train.length + lambda * w[j]);
  }

  // Evaluate on held-out rows only.
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (const i of test) {
    const pred = sigmoid(b + Z[i].reduce((s, v, j) => s + v * w[j], 0)) >= 0.5 ? 1 : 0;
    if (pred === 1 && y[i] === 1) tp++;
    else if (pred === 1) fp++;
    else if (y[i] === 1) fn++;
    else tn++;
  }
  const n = test.length;
  const testPositives = test.filter((i) => y[i] === 1).length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;

  // Importance: total absolute standardized weight per original feature.
  const byFeature = new Map<string, { total: number; signs: Set<number> }>();
  columns.forEach((c, j) => {
    const entry = byFeature.get(c.feature) ?? { total: 0, signs: new Set<number>() };
    entry.total += Math.abs(w[j]);
    if (Math.abs(w[j]) > 1e-6) entry.signs.add(Math.sign(w[j]));
    byFeature.set(c.feature, entry);
  });
  const totalWeight = [...byFeature.values()].reduce((s, e) => s + e.total, 0) || 1;
  const importance = [...byFeature.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([feature, e], idx) => ({
      feature,
      importance: e.total / totalWeight,
      rank: idx + 1,
      direction: (e.signs.size === 1 ? (e.signs.has(1) ? 'raises' : 'lowers') : 'mixed') as 'raises' | 'lowers' | 'mixed',
    }));

  return {
    accuracy: (tp + tn) / n,
    precision_score: precision,
    recall,
    f1_score: precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0,
    confusion_matrix: {
      true_positive: tp,
      false_positive: fp,
      true_negative: tn,
      false_negative: fn,
      positive_label: positive,
      negative_label: negative,
      train_rows: train.length,
      test_rows: n,
      baseline_accuracy: Math.max(testPositives, n - testPositives) / n,
    },
    feature_importance: importance,
    evaluated_rows: usable.length,
    target_distribution: distribution.map(([l, c]) => ({ label: l, count: c })),
  };
}
