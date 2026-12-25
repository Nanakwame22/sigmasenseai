// Checks the app's Six Sigma statistics. t-test and ANOVA references are from
// R 4.x on its built-in sleep and PlantGrowth datasets.
import { describe, expect, it } from 'vitest';
import { oneWayANOVA, pairedTTest, twoSampleTTest } from './statisticalTests';
import { pChart, processCapability, sigmaFromDpmo, xbarRLimits } from './sixSigma';

const g1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0];
const g2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4];

describe('hypothesis tests', () => {
  it('pooled t-test matches t.test(..., var.equal = TRUE)', () => {
    const r = twoSampleTTest(g1, g2);
    expect(r.testStatistic).toBeCloseTo(-1.860813, 4);
    expect(r.degreesOfFreedom).toBe(18);
    expect(r.pValue).toBeCloseTo(0.07919, 4);
    expect(r.confidenceIntervalLower).toBeCloseTo(-3.363874, 3);
  });
  it('paired t-test matches t.test(..., paired = TRUE)', () => {
    const r = pairedTTest(g1, g2);
    expect(r.testStatistic).toBeCloseTo(-4.062128, 4);
    expect(r.pValue).toBeCloseTo(0.002833, 5);
    expect(r.confidenceIntervalUpper).toBeCloseTo(-0.7001142, 3);
  });
  it('one-way ANOVA matches summary(aov(weight ~ group, PlantGrowth))', () => {
    const ctrl = [4.17, 5.58, 5.18, 6.11, 4.50, 4.61, 5.17, 4.53, 5.33, 5.14];
    const trt1 = [4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69];
    const trt2 = [6.31, 5.12, 5.54, 5.50, 5.37, 5.29, 4.92, 6.15, 5.80, 5.26];
    const r = oneWayANOVA([ctrl, trt1, trt2]);
    expect(r.fStatistic).toBeCloseTo(4.846088, 4);
    expect(r.pValue).toBeCloseTo(0.01591, 4);
    expect([r.dfBetween, r.dfWithin]).toEqual([2, 27]);
  });
});

describe('capability and charts', () => {
  it('computes Cp/Cpk from within sigma (MR̄ / 1.128)', () => {
    const v = [9, 10, 11, 10, 9, 10, 11, 10, 9, 10, 11, 10]; // every moving range is 1
    const c = processCapability(v, 7, 13);
    expect(c.sigmaWithin).toBeCloseTo(1 / 1.128, 10);
    expect(c.cp!).toBeCloseTo(6 / (6 / 1.128), 10);
    expect(c.cpk!).toBeCloseTo(c.cp!, 10); // centred process
    expect(c.observedPpm).toBe(0);
  });
  it('uses the right X̄-R constants', () => {
    const l = xbarRLimits([[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]]); // n = 5: A2 0.577, D4 2.114
    expect(l.rBar).toBe(4);
    expect(l.xbarUcl).toBeCloseTo(3.5 + 0.577 * 4, 10);
    expect(l.rUcl).toBeCloseTo(2.114 * 4, 10);
  });
  it('widens p-chart limits for small samples', () => {
    const p = pChart([5, 5], [50, 200]);
    expect(p.center).toBeCloseTo(0.04, 10);
    expect(p.points[0].ucl).toBeGreaterThan(p.points[1].ucl);
  });
  it('converts DPMO to the conventional sigma level', () => {
    expect(sigmaFromDpmo(3.4)).toBeCloseTo(6, 1);
    expect(sigmaFromDpmo(66807)).toBeCloseTo(3, 2);
  });
});
