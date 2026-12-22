/**
 * K-means clustering on standardized features, with the standard quality
 * measures (silhouette score, Davies–Bouldin index, inertia).
 */

export interface KMeansResult {
  /** Cluster index per input row. */
  assignments: number[];
  /** Centroids in standardized (z-score) units, one array per cluster. */
  centroids: number[][];
  sizes: number[];
  iterations: number;
  converged: boolean;
  /** Mean silhouette width, −1 to 1 (higher = better separated). */
  silhouette: number;
  /** Davies–Bouldin index, ≥ 0 (lower = better separated). */
  daviesBouldin: number;
  /** Within-cluster sum of squared distances, in standardized units. */
  inertia: number;
  /** Standardized data used for fitting. */
  standardized: number[][];
}

function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const sqDist = (a: number[], b: number[]) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);

export function standardize(data: number[][]): number[][] {
  const p = data[0].length;
  const means = Array.from({ length: p }, (_, j) => data.reduce((s, r) => s + r[j], 0) / data.length);
  const sds = Array.from({ length: p }, (_, j) => Math.sqrt(data.reduce((s, r) => s + (r[j] - means[j]) ** 2, 0) / data.length) || 1);
  return data.map((r) => r.map((v, j) => (v - means[j]) / sds[j]));
}

export function kMeans(data: number[][], k: number, maxIterations = 300): KMeansResult {
  const n = data.length;
  if (k < 2) throw new Error('Choose at least 2 clusters.');
  if (n < k * 2) throw new Error(`Need at least ${k * 2} rows with numeric values for ${k} clusters (found ${n}).`);
  const X = standardize(data);
  const rand = seededRandom(n * 31 + k);

  // k-means++ initialisation (deterministic for the same data).
  const centroids: number[][] = [X[Math.floor(rand() * n)]];
  while (centroids.length < k) {
    const d2 = X.map((x) => Math.min(...centroids.map((c) => sqDist(x, c))));
    const total = d2.reduce((s, v) => s + v, 0);
    if (total === 0) throw new Error('The selected features have too few distinct values to form that many clusters.');
    let r = rand() * total;
    let idx = 0;
    while (idx < n - 1 && r > d2[idx]) { r -= d2[idx]; idx++; }
    centroids.push([...X[idx]]);
  }

  // Lloyd iterations until assignments stop changing.
  let assignments = new Array(n).fill(-1);
  let iterations = 0;
  let converged = false;
  for (; iterations < maxIterations; iterations++) {
    const next = X.map((x) => {
      let best = 0;
      let bestD = Infinity;
      centroids.forEach((c, j) => { const d = sqDist(x, c); if (d < bestD) { bestD = d; best = j; } });
      return best;
    });
    if (next.every((a, i) => a === assignments[i])) { converged = true; break; }
    assignments = next;
    for (let j = 0; j < k; j++) {
      const members = X.filter((_, i) => assignments[i] === j);
      if (members.length) centroids[j] = members[0].map((_, d) => members.reduce((s, m) => s + m[d], 0) / members.length);
      else centroids[j] = [...X[Math.floor(rand() * n)]]; // re-seed an empty cluster
    }
  }

  const sizes = centroids.map((_, j) => assignments.filter((a) => a === j).length);
  const inertia = X.reduce((s, x, i) => s + sqDist(x, centroids[assignments[i]]), 0);

  // Silhouette: exact for up to 2,000 rows, otherwise on a fixed sample.
  const sampleIdx = n <= 2000 ? X.map((_, i) => i) : Array.from({ length: 2000 }, (_, i) => Math.floor((i * n) / 2000));
  let silSum = 0;
  let silCount = 0;
  for (const i of sampleIdx) {
    const own = assignments[i];
    if (sizes[own] <= 1) continue; // silhouette is 0 for singletons by convention
    const sums = new Array(k).fill(0);
    const counts = new Array(k).fill(0);
    for (const j of sampleIdx) {
      if (j === i) continue;
      sums[assignments[j]] += Math.sqrt(sqDist(X[i], X[j]));
      counts[assignments[j]]++;
    }
    const a = counts[own] ? sums[own] / counts[own] : 0;
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own && counts[c]) b = Math.min(b, sums[c] / counts[c]);
    if (!Number.isFinite(b)) continue;
    silSum += (b - a) / Math.max(a, b);
    silCount++;
  }
  const silhouette = silCount ? silSum / silCount : 0;

  // Davies–Bouldin.
  const scatter = centroids.map((c, j) => {
    const members = X.filter((_, i) => assignments[i] === j);
    return members.length ? members.reduce((s, m) => s + Math.sqrt(sqDist(m, c)), 0) / members.length : 0;
  });
  let db = 0;
  for (let i = 0; i < k; i++) {
    let worst = 0;
    for (let j = 0; j < k; j++) {
      if (i === j) continue;
      const sep = Math.sqrt(sqDist(centroids[i], centroids[j]));
      if (sep > 0) worst = Math.max(worst, (scatter[i] + scatter[j]) / sep);
    }
    db += worst;
  }

  return { assignments, centroids, sizes, iterations, converged, silhouette, daviesBouldin: db / k, inertia, standardized: X };
}
