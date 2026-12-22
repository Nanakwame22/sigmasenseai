// Statistical Testing Service for Hypothesis Testing.
// p-values and critical values are exact (regularized incomplete beta / gamma
// functions), shared with the regression in ./regression.

import { fTestPValue, lnGamma, tCritical, tTestPValue } from './regression';

export interface TTestResult {
  testStatistic: number;
  pValue: number;
  degreesOfFreedom: number;
  confidenceIntervalLower: number;
  confidenceIntervalUpper: number;
  result: 'reject_null' | 'fail_to_reject';
  effectSize: number;
}

export interface ChiSquareResult {
  testStatistic: number;
  pValue: number;
  degreesOfFreedom: number;
  result: 'reject_null' | 'fail_to_reject';
}

export interface ANOVAResult {
  fStatistic: number;
  pValue: number;
  dfBetween: number;
  dfWithin: number;
  result: 'reject_null' | 'fail_to_reject';
}

// ── Descriptive helpers (sample statistics, n − 1 denominator) ──────────────

function mean(values: number[]): number {
  return values.reduce((sum, val) => sum + val, 0) / values.length;
}

function sampleVariance(values: number[]): number {
  const avg = mean(values);
  return values.reduce((s, v) => s + (v - avg) ** 2, 0) / (values.length - 1);
}

function sampleSD(values: number[]): number {
  return Math.sqrt(sampleVariance(values));
}

function requireSize(values: number[], min: number, label: string) {
  if (values.length < min) throw new Error(`${label} needs at least ${min} values (got ${values.length}).`);
}

// ── Distributions ───────────────────────────────────────────────────────────

/** Regularized lower incomplete gamma P(a, x). */
function regularizedGammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const gln = lnGamma(a);
  if (x < a + 1) {
    // Series expansion
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  // Continued fraction for Q, then P = 1 − Q
  const FPMIN = 1e-300;
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Upper-tail p-value for a chi-square statistic. */
export function chiSquarePValue(x: number, df: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x <= 0) return 1;
  return Math.max(0, 1 - regularizedGammaP(df / 2, x / 2));
}

/** Standard normal CDF (exact via the incomplete gamma function). */
export function normalCDF(z: number): number {
  const p = 0.5 * regularizedGammaP(0.5, (z * z) / 2);
  return z >= 0 ? 0.5 + p : 0.5 - p;
}

/** Inverse standard normal CDF, by bisection. */
export function normalQuantile(p: number): number {
  let lo = -40;
  let hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (normalCDF(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const decide = (pValue: number, alpha: number) => (pValue < alpha ? 'reject_null' as const : 'fail_to_reject' as const);

// ── Tests ───────────────────────────────────────────────────────────────────

/** Two-sample (pooled-variance Student) t-test from summary statistics. */
export function twoSampleTTestFromSummary(
  mean1: number,
  mean2: number,
  sd1: number,
  sd2: number,
  n1: number,
  n2: number,
  alpha: number = 0.05
): TTestResult {
  if (n1 < 2 || n2 < 2) throw new Error('Each sample must contain at least 2 observations');
  const df = n1 + n2 - 2;
  const pooledVar = ((n1 - 1) * sd1 * sd1 + (n2 - 1) * sd2 * sd2) / df;
  const standardError = Math.sqrt(pooledVar * (1 / n1 + 1 / n2));
  const diff = mean1 - mean2;
  if (standardError === 0) throw new Error('Both samples have zero spread, so the test cannot be computed.');
  const testStatistic = diff / standardError;
  const pValue = tTestPValue(testStatistic, df);
  const margin = tCritical(alpha, df) * standardError;
  return {
    testStatistic,
    pValue,
    degreesOfFreedom: df,
    confidenceIntervalLower: diff - margin,
    confidenceIntervalUpper: diff + margin,
    result: decide(pValue, alpha),
    effectSize: diff / Math.sqrt(pooledVar), // Cohen's d
  };
}

// Two-sample t-test
export function twoSampleTTest(sample1: number[], sample2: number[], alpha: number = 0.05): TTestResult {
  requireSize(sample1, 2, 'Sample 1');
  requireSize(sample2, 2, 'Sample 2');
  return twoSampleTTestFromSummary(
    mean(sample1), mean(sample2), sampleSD(sample1), sampleSD(sample2), sample1.length, sample2.length, alpha
  );
}

// One-sample t-test
export function oneSampleTTest(sample: number[], populationMean: number, alpha: number = 0.05): TTestResult {
  requireSize(sample, 2, 'The sample');
  const n = sample.length;
  const sampleMean = mean(sample);
  const sd = sampleSD(sample);
  if (sd === 0) throw new Error('The values do not vary, so the test cannot be computed.');
  const standardError = sd / Math.sqrt(n);
  const testStatistic = (sampleMean - populationMean) / standardError;
  const df = n - 1;
  const pValue = tTestPValue(testStatistic, df);
  const margin = tCritical(alpha, df) * standardError;
  return {
    testStatistic,
    pValue,
    degreesOfFreedom: df,
    confidenceIntervalLower: sampleMean - margin,
    confidenceIntervalUpper: sampleMean + margin,
    result: decide(pValue, alpha),
    effectSize: (sampleMean - populationMean) / sd,
  };
}

// Paired t-test (on before − after differences; the interval is for the mean difference)
export function pairedTTest(before: number[], after: number[], alpha: number = 0.05): TTestResult {
  if (before.length !== after.length) {
    throw new Error('Samples must have equal length for paired t-test');
  }
  const differences = before.map((val, i) => val - after[i]);
  return oneSampleTTest(differences, 0, alpha);
}

// Chi-square test for independence
export function chiSquareTest(observed: number[][], alpha: number = 0.05): ChiSquareResult {
  const rows = observed.length;
  const cols = observed[0]?.length ?? 0;
  if (rows < 2 || cols < 2) throw new Error('A chi-square test needs at least a 2 × 2 table.');

  const rowTotals = observed.map((row) => row.reduce((sum, val) => sum + val, 0));
  const colTotals = observed[0].map((_, j) => observed.reduce((sum, row) => sum + row[j], 0));
  const grandTotal = rowTotals.reduce((sum, val) => sum + val, 0);
  if (rowTotals.some((t) => t === 0) || colTotals.some((t) => t === 0)) {
    throw new Error('Every row and column needs at least one observation.');
  }

  let chiSquare = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const expected = (rowTotals[i] * colTotals[j]) / grandTotal;
      chiSquare += (observed[i][j] - expected) ** 2 / expected;
    }
  }

  const df = (rows - 1) * (cols - 1);
  const pValue = chiSquarePValue(chiSquare, df);
  return { testStatistic: chiSquare, pValue, degreesOfFreedom: df, result: decide(pValue, alpha) };
}

// One-way ANOVA
export function oneWayANOVA(groups: number[][], alpha: number = 0.05): ANOVAResult {
  const k = groups.length;
  if (k < 2) throw new Error('ANOVA needs at least 2 groups.');
  groups.forEach((g, i) => requireSize(g, 2, `Group ${i + 1}`));
  const n = groups.reduce((sum, group) => sum + group.length, 0);
  const grandMean = mean(groups.flat());
  const groupMeans = groups.map(mean);

  const ssb = groups.reduce((s, g, i) => s + g.length * (groupMeans[i] - grandMean) ** 2, 0);
  const ssw = groups.reduce((s, g, i) => s + g.reduce((t, v) => t + (v - groupMeans[i]) ** 2, 0), 0);

  const dfBetween = k - 1;
  const dfWithin = n - k;
  if (ssw === 0) throw new Error('Values do not vary within groups, so the test cannot be computed.');
  const fStatistic = ssb / dfBetween / (ssw / dfWithin);
  const pValue = fTestPValue(fStatistic, dfBetween, dfWithin);

  return { fStatistic, pValue, dfBetween, dfWithin, result: decide(pValue, alpha) };
}

// Z-test for two proportions
export function zTestProportions(
  successes1: number,
  n1: number,
  successes2: number,
  n2: number,
  alpha: number = 0.05
): {
  testStatistic: number;
  pValue: number;
  result: 'reject_null' | 'fail_to_reject';
} {
  if (n1 <= 0 || n2 <= 0) throw new Error('Both sample sizes must be greater than zero.');
  const p1 = successes1 / n1;
  const p2 = successes2 / n2;
  const pooledP = (successes1 + successes2) / (n1 + n2);
  const standardError = Math.sqrt(pooledP * (1 - pooledP) * (1 / n1 + 1 / n2));
  if (standardError === 0) throw new Error('Both proportions are 0% or 100%, so the test cannot be computed.');
  const testStatistic = (p1 - p2) / standardError;
  const pValue = 2 * (1 - normalCDF(Math.abs(testStatistic)));
  return { testStatistic, pValue, result: decide(pValue, alpha) };
}

/** Per-group sample size for a two-sided two-sample t-test (normal approximation). */
export function calculateSampleSize(effectSize: number, alpha: number = 0.05, power: number = 0.8): number {
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = normalQuantile(power);
  return Math.ceil(2 * ((zAlpha + zBeta) / effectSize) ** 2);
}
