// Shared statistics engine: one copy of the maths for the web app
// (src/services/*) and the edge functions (agents), so a chart, a hypothesis
// test and an agent's verdict always agree.
//
// Pure functions, no I/O, no runtime-specific APIs: runs in the browser,
// Node (tests) and Deno. p-values are exact (incomplete beta / gamma).

// ── Distributions ───────────────────────────────────────────────────────────

/** ln Γ(z), Lanczos approximation (g = 7, n = 9). */
export function lnGamma(z: number): number {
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
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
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

/** Regularized lower incomplete gamma P(a, x). */
export function regularizedGammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const gln = lnGamma(a);
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Two-sided p-value for a t statistic (df may be fractional, as in Welch). */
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

/** Two-sided critical t value for alpha (0.05 → ~1.96 for large df). */
export function tCritical(alpha: number, df: number): number {
  let lo = 0, hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tTestPValue(mid, df) > alpha) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Upper-tail p-value for a chi-square statistic. */
export function chiSquarePValue(x: number, df: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x <= 0) return 1;
  return Math.max(0, 1 - regularizedGammaP(df / 2, x / 2));
}

/** Standard normal CDF. */
export function normalCDF(z: number): number {
  const p = 0.5 * regularizedGammaP(0.5, (z * z) / 2);
  return z >= 0 ? 0.5 + p : 0.5 - p;
}

/** Inverse standard normal CDF, by bisection. */
export function normalQuantile(p: number): number {
  let lo = -40, hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (normalCDF(mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// ── Descriptives ────────────────────────────────────────────────────────────

export const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
export function sampleVariance(v: number[]): number {
  const m = mean(v);
  return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1);
}
export const sampleSD = (v: number[]) => Math.sqrt(sampleVariance(v));
export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ── Two-sample tests ────────────────────────────────────────────────────────

export interface WelchResult {
  t: number;
  df: number;
  pValue: number;
  /** Difference in means (sample 2 − sample 1) with its two-sided CI. */
  diff: number;
  ciLower: number;
  ciUpper: number;
}

/**
 * Welch's two-sample t-test (unequal variances). The default for
 * before/after comparisons, where the spread often changes too.
 */
export function welchTTest(a: number[], b: number[], alpha = 0.05): WelchResult {
  if (a.length < 2 || b.length < 2) throw new Error('Each sample needs at least 2 values.');
  const va = sampleVariance(a) / a.length, vb = sampleVariance(b) / b.length;
  const se = Math.sqrt(va + vb);
  const diff = mean(b) - mean(a);
  if (!(se > 0)) throw new Error('Neither sample varies, so the test cannot be computed.');
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  const t = diff / se;
  const margin = tCritical(alpha, df) * se;
  return { t, df, pValue: tTestPValue(t, df), diff, ciLower: diff - margin, ciUpper: diff + margin };
}

export interface MannWhitneyResult {
  /** R's W: the rank-sum statistic for sample a (U of a). */
  w: number;
  z: number;
  pValue: number;
}

/**
 * Mann-Whitney U (Wilcoxon rank-sum) test, two-sided, normal approximation
 * with continuity and tie corrections (matches R's wilcox.test with ties).
 * For skewed data such as wait times and lengths of stay.
 */
export function mannWhitneyU(a: number[], b: number[]): MannWhitneyResult {
  if (a.length < 2 || b.length < 2) throw new Error('Each sample needs at least 2 values.');
  const all = [...a.map((v) => ({ v, g: 0 })), ...b.map((v) => ({ v, g: 1 }))].sort((x, y) => x.v - y.v);
  const ranks = new Array<number>(all.length);
  let tieTerm = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j + 1 < all.length && all[j + 1].v === all[i].v) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[k] = r;
    const t = j - i + 1;
    tieTerm += t ** 3 - t;
    i = j + 1;
  }
  const n1 = a.length, n2 = b.length, n = n1 + n2;
  const r1 = all.reduce((s, x, i) => (x.g === 0 ? s + ranks[i] : s), 0);
  const w = r1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const sigma = Math.sqrt((n1 * n2 / 12) * ((n + 1) - tieTerm / (n * (n - 1))));
  if (!(sigma > 0)) return { w, z: 0, pValue: 1 };
  const d = w - mu;
  const z = (d - Math.sign(d) * 0.5) / sigma;
  return { w, z, pValue: Math.min(1, 2 * (1 - normalCDF(Math.abs(z)))) };
}

export interface NormalityResult {
  /** Anderson-Darling A² and its small-sample adjusted A*². */
  a2: number;
  a2Adjusted: number;
  pValue: number;
  normal: boolean;
}

/**
 * Anderson-Darling normality test (mean and SD estimated from the data),
 * p-value from D'Agostino & Stephens (1986). Needs 8+ values.
 */
export function andersonDarling(values: number[], alpha = 0.05): NormalityResult {
  const n = values.length;
  if (n < 8) throw new Error('A normality test needs at least 8 values.');
  const m = mean(values), s = sampleSD(values);
  if (!(s > 0)) throw new Error('The values do not vary, so normality cannot be tested.');
  const x = [...values].sort((p, q) => p - q);
  const clamp = (p: number) => Math.min(1 - 1e-15, Math.max(1e-15, p));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const fi = clamp(normalCDF((x[i] - m) / s));
    const fr = clamp(normalCDF((x[n - 1 - i] - m) / s));
    sum += (2 * i + 1) * (Math.log(fi) + Math.log(1 - fr));
  }
  const a2 = -n - sum / n;
  const a = a2 * (1 + 0.75 / n + 2.25 / (n * n));
  const pValue = a >= 0.6 ? Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a)
    : a >= 0.34 ? Math.exp(0.9177 - 4.279 * a - 1.38 * a * a)
    : a >= 0.2 ? 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a)
    : 1 - Math.exp(-13.436 + 101.14 * a - 223.73 * a * a);
  const p = Math.min(1, Math.max(0, pValue));
  return { a2, a2Adjusted: a, pValue: p, normal: p >= alpha };
}

// ── Control charts ──────────────────────────────────────────────────────────

export interface IMRLimits {
  center: number;
  ucl: number;
  lcl: number;
  mrBar: number;
  mrUcl: number;
  /** Within-process sigma estimated from the average moving range (MR̄ / 1.128). */
  sigmaWithin: number;
  movingRanges: number[];
}

/** Individuals and moving-range chart limits. */
export function imrLimits(values: number[]): IMRLimits {
  if (values.length < 2) throw new Error('An I-MR chart needs at least 2 values.');
  const movingRanges = values.slice(1).map((v, i) => Math.abs(v - values[i]));
  const mrBar = mean(movingRanges);
  const center = mean(values);
  return {
    center,
    ucl: center + 2.66 * mrBar,
    lcl: center - 2.66 * mrBar,
    mrBar,
    mrUcl: 3.267 * mrBar,
    sigmaWithin: mrBar / 1.128,
    movingRanges,
  };
}

export interface RuleViolation {
  rule: number;
  index: number; // index of the point that completes the pattern
  description: string;
}

export const NELSON_RULES: Record<number, string> = {
  1: 'One point beyond 3σ from the center line',
  2: 'Nine points in a row on the same side of the center line',
  3: 'Six points in a row steadily increasing or decreasing',
  4: 'Fourteen points in a row alternating up and down',
  5: 'Two of three points beyond 2σ on the same side',
  6: 'Four of five points beyond 1σ on the same side',
  7: 'Fifteen points in a row within 1σ of the center line',
  8: 'Eight points in a row beyond 1σ on either side',
};

/** Apply the eight Nelson rules to a series given its center line and sigma. */
export function nelsonRules(values: number[], center: number, sigma: number): RuleViolation[] {
  const out: RuleViolation[] = [];
  if (!(sigma > 0)) return out;
  const z = values.map((v) => (v - center) / sigma);
  const add = (rule: number, index: number) => out.push({ rule, index, description: NELSON_RULES[rule] });

  for (let i = 0; i < z.length; i++) {
    if (Math.abs(z[i]) > 3) add(1, i);
    if (i >= 8) {
      const w = z.slice(i - 8, i + 1);
      if (w.every((x) => x > 0) || w.every((x) => x < 0)) add(2, i);
    }
    if (i >= 5) {
      const w = values.slice(i - 5, i + 1);
      const up = w.every((x, k) => k === 0 || x > w[k - 1]);
      const down = w.every((x, k) => k === 0 || x < w[k - 1]);
      if (up || down) add(3, i);
    }
    if (i >= 13) {
      const w = values.slice(i - 13, i + 1);
      const d = w.slice(1).map((x, k) => Math.sign(x - w[k]));
      if (d.every((s, k) => s !== 0 && (k === 0 || s === -d[k - 1]))) add(4, i);
    }
    if (i >= 2) {
      const w = z.slice(i - 2, i + 1);
      if (w.filter((x) => x > 2).length >= 2 || w.filter((x) => x < -2).length >= 2) add(5, i);
    }
    if (i >= 4) {
      const w = z.slice(i - 4, i + 1);
      if (w.filter((x) => x > 1).length >= 4 || w.filter((x) => x < -1).length >= 4) add(6, i);
    }
    if (i >= 14 && z.slice(i - 14, i + 1).every((x) => Math.abs(x) < 1)) add(7, i);
    if (i >= 7 && z.slice(i - 7, i + 1).every((x) => Math.abs(x) > 1)) add(8, i);
  }
  return out;
}

// ── Before / after ──────────────────────────────────────────────────────────

export type ChangeVerdict = 'improved' | 'worse' | 'no_change' | 'unknown_direction' | 'not_enough_data';

export interface BeforeAfterResult {
  verdict: ChangeVerdict;
  n1: number;
  n2: number;
  before?: number;
  after?: number;
  /** Relative change of the mean (after vs before), % of |before|; null if before is 0. */
  changePct?: number | null;
  /** Standardized difference (after − before) / pooled SD. */
  effectSize?: number;
  pValue?: number;
  test?: 'welch' | 'mann_whitney';
  /** 95% interval for the change in the mean (Welch), when that test ran. */
  ciLower?: number;
  ciUpper?: number;
  /** One sentence describing the evidence, for people. */
  evidence?: string;
}

export interface BeforeAfterOptions {
  /** true: lower values are better; false: higher are better; null: unknown. */
  lowerIsBetter: boolean | null;
  alpha?: number;
  /** Minimum samples on each side. */
  minN?: number;
  /** Smallest change that matters in practice (default: |d| ≥ 0.3 and ≥ 3%). */
  minEffect?: number;
  minChangePct?: number;
}

/**
 * Did a change work? Compares samples before and after it. A change counts
 * only if it is statistically significant (p < alpha) and big enough to
 * matter. Uses Welch's t-test, or Mann-Whitney when either side is clearly
 * not normal (Anderson-Darling), as with skewed waits and lengths of stay.
 */
export function beforeAfter(before: number[], after: number[], opts: BeforeAfterOptions): BeforeAfterResult {
  const alpha = opts.alpha ?? 0.05;
  const minN = opts.minN ?? 5;
  const n1 = before.length, n2 = after.length;
  if (n1 < minN || n2 < minN) return { verdict: 'not_enough_data', n1, n2 };

  const b = mean(before), a = mean(after);
  const pooled = Math.sqrt((sampleVariance(before) + sampleVariance(after)) / 2);
  const effectSize = pooled > 0 ? (a - b) / pooled : a === b ? 0 : Math.sign(a - b) * Infinity;
  const changePct = b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null;

  const skewed = [before, after].some((s) => {
    if (s.length < 8 || !(sampleSD(s) > 0)) return false;
    return !andersonDarling(s, 0.01).normal;
  });

  let pValue: number;
  let test: 'welch' | 'mann_whitney';
  let ciLower: number | undefined, ciUpper: number | undefined;
  if (pooled === 0) {
    pValue = a === b ? 1 : 0;
    test = 'welch';
  } else if (skewed) {
    pValue = mannWhitneyU(before, after).pValue;
    test = 'mann_whitney';
  } else {
    const w = welchTTest(before, after, alpha);
    pValue = w.pValue; test = 'welch'; ciLower = w.ciLower; ciUpper = w.ciUpper;
  }

  const significant = pValue < alpha;
  const bigEnough = Math.abs(effectSize) >= (opts.minEffect ?? 0.3)
    && (changePct === null || Math.abs(changePct) >= (opts.minChangePct ?? 3));
  const base = { n1, n2, before: b, after: a, changePct, effectSize, pValue, test, ciLower, ciUpper };
  const evidence = describeEvidence(pValue, test, n1, n2);

  if (!significant || !bigEnough) return { verdict: 'no_change', ...base, evidence };
  if (opts.lowerIsBetter === null) return { verdict: 'unknown_direction', ...base, evidence };
  return { verdict: (a < b) === opts.lowerIsBetter ? 'improved' : 'worse', ...base, evidence };
}

/** Plain-language strength of evidence, e.g. "very unlikely to be chance (p = 0.003, Welch t-test, 20 vs 18 points)". */
export function describeEvidence(pValue: number, test: 'welch' | 'mann_whitney', n1: number, n2: number): string {
  const p = pValue < 0.001 ? 'p < 0.001' : `p = ${pValue.toFixed(3)}`;
  const strength = pValue < 0.01 ? 'very unlikely to be chance'
    : pValue < 0.05 ? 'unlikely to be chance'
    : pValue < 0.2 ? 'could easily be chance'
    : 'no sign of a real change';
  const name = test === 'welch' ? 'Welch t-test' : 'Mann-Whitney test';
  return `${strength} (${p}, ${name}, ${n1} vs ${n2} points)`;
}
