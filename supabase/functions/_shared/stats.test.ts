// Reference values come from R 4.x (stats package) on its built-in datasets,
// so the engine is checked against an independent implementation.
import { describe, expect, it } from 'vitest';
import {
  andersonDarling, beforeAfter, chiSquarePValue, fTestPValue, imrLimits, mannWhitneyU, nelsonRules,
  normalCDF, normalQuantile, tCritical, tTestPValue, welchTTest,
} from './stats';

// R: sleep$extra by group (Student's sleep data).
const g1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0];
const g2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4];

describe('distributions', () => {
  it('matches R quantiles and tail probabilities', () => {
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);          // qnorm(0.975)
    expect(normalCDF(1.96)).toBeCloseTo(0.9750021, 6);               // pnorm(1.96)
    expect(chiSquarePValue(3.841459, 1)).toBeCloseTo(0.05, 5);       // pchisq(., 1, lower = FALSE)
    expect(tCritical(0.05, 10)).toBeCloseTo(2.228139, 4);            // qt(0.975, 10)
    expect(tTestPValue(2.228139, 10)).toBeCloseTo(0.05, 5);
    expect(fTestPValue(4.846088, 2, 27)).toBeCloseTo(0.01591, 4);    // PlantGrowth ANOVA
  });
});

describe('Welch t-test', () => {
  it('matches t.test(extra ~ group, data = sleep)', () => {
    const r = welchTTest(g1, g2);
    expect(r.t).toBeCloseTo(1.860813, 4);   // sign flipped: we report g2 − g1
    expect(r.df).toBeCloseTo(17.77647, 3);
    expect(r.pValue).toBeCloseTo(0.07939, 4);
    expect(r.ciLower).toBeCloseTo(-0.2054832, 3);
    expect(r.ciUpper).toBeCloseTo(3.3654832, 3);
  });
});

describe('Mann-Whitney', () => {
  it('matches wilcox.test(extra ~ group, data = sleep, exact = FALSE)', () => {
    const r = mannWhitneyU(g1, g2);
    expect(r.w).toBe(25.5);
    expect(r.pValue).toBeCloseTo(0.06933, 4);
  });
  it('is symmetric and handles identical samples', () => {
    expect(mannWhitneyU(g2, g1).pValue).toBeCloseTo(mannWhitneyU(g1, g2).pValue, 10);
    expect(mannWhitneyU([1, 1, 1], [1, 1, 1]).pValue).toBe(1);
  });
});

describe('Anderson-Darling', () => {
  const n = 40;
  const normalish = Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n));
  const skewed = Array.from({ length: n }, (_, i) => (-Math.log(1 - (i + 0.5) / n)) ** 2); // heavy right tail
  it('accepts normal data and rejects skewed data', () => {
    expect(andersonDarling(normalish).normal).toBe(true);
    expect(andersonDarling(normalish).pValue).toBeGreaterThan(0.5);
    const s = andersonDarling(skewed);
    expect(s.normal).toBe(false);
    expect(s.pValue).toBeLessThan(0.01);
  });
  it('refuses tiny or constant samples', () => {
    expect(() => andersonDarling([1, 2, 3])).toThrow();
    expect(() => andersonDarling(Array(10).fill(5))).toThrow();
  });
});

describe('control charts', () => {
  it('computes I-MR limits from the average moving range', () => {
    const l = imrLimits([10, 12, 11, 13, 12]);
    expect(l.center).toBeCloseTo(11.6, 10);
    expect(l.mrBar).toBeCloseTo(1.5, 10);             // (2 + 1 + 2 + 1) / 4
    expect(l.ucl).toBeCloseTo(11.6 + 2.66 * 1.5, 10);
    expect(l.sigmaWithin).toBeCloseTo(1.5 / 1.128, 10);
  });
  it('flags Nelson rules 1, 2 and 3', () => {
    const rules = (v: number[]) => new Set(nelsonRules(v, 0, 1).map((x) => x.rule));
    expect(rules([0, 0.2, -0.1, 3.5])).toContain(1);
    expect(rules([0.5, 0.4, 0.6, 0.3, 0.5, 0.2, 0.7, 0.4, 0.5])).toContain(2);
    expect(rules([-1, -0.6, -0.2, 0.1, 0.4, 0.8])).toContain(3);
    expect(rules([0.1, -0.2, 0.3, -0.1])).toEqual(new Set());
  });
});

describe('beforeAfter', () => {
  const before = [50, 52, 49, 51, 53, 50, 48, 52, 51, 50, 49, 52];
  const after = before.map((x) => x - 6);
  it('calls a clear, significant drop an improvement when lower is better', () => {
    const r = beforeAfter(before, after, { lowerIsBetter: true });
    expect(r.verdict).toBe('improved');
    expect(r.test).toBe('welch');
    expect(r.pValue!).toBeLessThan(0.001);
    expect(r.changePct!).toBeCloseTo(-11.86, 2);
    expect(r.evidence).toContain('very unlikely to be chance');
  });
  it('calls the same drop worse when higher is better, and asks when direction is unknown', () => {
    expect(beforeAfter(before, after, { lowerIsBetter: false }).verdict).toBe('worse');
    expect(beforeAfter(before, after, { lowerIsBetter: null }).verdict).toBe('unknown_direction');
  });
  it('does not call noise a change', () => {
    // Same distribution shuffled: big-looking swings, no real shift (sleep data p ≈ 0.08).
    expect(beforeAfter(g1, g2, { lowerIsBetter: false }).verdict).toBe('no_change');
  });
  it('needs enough data on both sides', () => {
    expect(beforeAfter([1, 2], [3, 4, 5, 6, 7], { lowerIsBetter: true }).verdict).toBe('not_enough_data');
  });
  it('switches to Mann-Whitney for clearly skewed data', () => {
    const skewBefore = [30, 31, 29, 32, 30, 31, 33, 30, 29, 31, 30, 32, 30, 31, 240, 300];
    const skewAfter = [20, 21, 19, 22, 20, 21, 23, 20, 19, 21, 20, 22, 20, 21, 19, 22];
    const r = beforeAfter(skewBefore, skewAfter, { lowerIsBetter: true });
    expect(r.test).toBe('mann_whitney');
    expect(r.verdict).toBe('improved');
  });
});
