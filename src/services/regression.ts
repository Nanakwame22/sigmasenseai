/**
 * Ordinary least squares multiple regression with exact t / F p-values.
 * Pure functions; no I/O. Used by the DMAIC Analyze view.
 */

// ── Distribution helpers ────────────────────────────────────────────────────

export function lnGamma(z: number): number {
  // Lanczos approximation (g = 7, n = 9)
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(x: number, a: number, b: number): number {
  const MAX_ITER = 300;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta function I_x(a, b). */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(x, a, b)) / a
    : 1 - (front * betaContinuedFraction(1 - x, b, a)) / b;
}

/** Two-sided p-value for a t statistic with df degrees of freedom. */
export function tTestPValue(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  return regularizedIncompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** Upper-tail p-value for an F statistic. */
export function fTestPValue(f: number, df1: number, df2: number): number {
  if (!Number.isFinite(f)) return 0;
  if (f <= 0) return 1;
  return regularizedIncompleteBeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2);
}

/** Two-sided critical t value (e.g. 0.05 → ~1.96 for large df), by bisection. */
export function tCritical(alpha: number, df: number): number {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tTestPValue(mid, df) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// ── Linear algebra ──────────────────────────────────────────────────────────

/** Inverse of a small square matrix by Gauss-Jordan; null if singular. */
function invert(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= p;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

function meanOf(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function sdOf(values: number[]): number {
  const m = meanOf(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (values.length - 1));
}

export function pearson(x: number[], y: number[]): number {
  const mx = meanOf(x);
  const my = meanOf(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
}

// ── OLS ─────────────────────────────────────────────────────────────────────

export interface RegressionCoefficient {
  name: string;
  coefficient: number;
  standardError: number;
  tStatistic: number;
  pValue: number;
  ci95: [number, number];
  /** Coefficient in standard-deviation units; null for the intercept. */
  standardizedBeta: number | null;
  /** Variance inflation factor; null for the intercept or a single predictor. */
  vif: number | null;
}

export interface RegressionResult {
  n: number;
  predictors: number;
  rSquared: number;
  adjustedRSquared: number;
  fStatistic: number;
  fPValue: number;
  residualStandardError: number;
  durbinWatson: number;
  coefficients: RegressionCoefficient[];
  fitted: number[];
  residuals: number[];
  /** Leverage (hat-matrix diagonal) of each observation. */
  leverage: number[];
}

export type RegressionError = { error: string };

function fitCore(y: number[], xs: number[][]) {
  const n = y.length;
  const k = xs.length;
  const X = y.map((_, i) => [1, ...xs.map((col) => col[i])]);
  const p = k + 1;
  const xtx = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => X.reduce((s, row) => s + row[a] * row[b], 0)));
  const inv = invert(xtx);
  if (!inv) return null;
  const xty = Array.from({ length: p }, (_, a) => X.reduce((s, row, i) => s + row[a] * y[i], 0));
  const beta = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));
  const fitted = X.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
  const residuals = y.map((v, i) => v - fitted[i]);
  const my = meanOf(y);
  const sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  const sse = residuals.reduce((s, v) => s + v * v, 0);
  const leverage = X.map((row) => row.reduce((s, a, i) => s + a * row.reduce((t, b, j) => t + inv[i][j] * b, 0), 0));
  return { n, k, p, inv, beta, fitted, residuals, sst, sse, leverage };
}

/**
 * Regress y on the predictor columns xs (each the same length as y).
 * Returns an error object when the data cannot support the model.
 */
export function olsRegression(y: number[], xs: number[][], names: string[]): RegressionResult | RegressionError {
  const n = y.length;
  const k = xs.length;
  if (k === 0) return { error: 'Choose at least one predictor.' };
  if (n < k + 3) return { error: `Need at least ${k + 3} matching observations for ${k} predictor(s); found ${n}.` };
  if (sdOf(y) === 0) return { error: 'The outcome does not vary across the matched observations.' };
  const constant = names.filter((_, j) => sdOf(xs[j]) === 0);
  if (constant.length) return { error: `These predictors do not vary across the matched observations: ${constant.join(', ')}.` };

  const core = fitCore(y, xs);
  if (!core) return { error: 'Predictors are perfectly correlated with each other; remove one and try again.' };
  const { inv, beta, fitted, residuals, sst, sse, p, leverage } = core;

  const dfResid = n - p;
  const sigma2 = sse / dfResid;
  const rSquared = sst === 0 ? 0 : 1 - sse / sst;
  const adjustedRSquared = 1 - (1 - rSquared) * ((n - 1) / dfResid);
  const fStatistic = (sst - sse) / k / sigma2;
  const tc = tCritical(0.05, dfResid);
  const sdY = sdOf(y);

  const coefficients: RegressionCoefficient[] = beta.map((b, j) => {
    const se = Math.sqrt(Math.max(0, sigma2 * inv[j][j]));
    const t = se === 0 ? Infinity : b / se;
    let vif: number | null = null;
    if (j > 0 && k > 1) {
      const others = xs.filter((_, idx) => idx !== j - 1);
      const aux = fitCore(xs[j - 1], others);
      if (aux && aux.sst > 0) {
        const r2 = 1 - aux.sse / aux.sst;
        vif = r2 >= 1 ? Infinity : 1 / (1 - r2);
      }
    }
    return {
      name: j === 0 ? '(Intercept)' : names[j - 1],
      coefficient: b,
      standardError: se,
      tStatistic: t,
      pValue: tTestPValue(t, dfResid),
      ci95: [b - tc * se, b + tc * se],
      standardizedBeta: j === 0 ? null : (b * sdOf(xs[j - 1])) / sdY,
      vif,
    };
  });

  let dwNum = 0;
  for (let i = 1; i < residuals.length; i++) dwNum += (residuals[i] - residuals[i - 1]) ** 2;

  return {
    n,
    predictors: k,
    rSquared,
    adjustedRSquared,
    fStatistic,
    fPValue: fTestPValue(fStatistic, k, dfResid),
    residualStandardError: Math.sqrt(sigma2),
    durbinWatson: sse === 0 ? 2 : dwNum / sse,
    coefficients,
    fitted,
    residuals,
    leverage,
  };
}
