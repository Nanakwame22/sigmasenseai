/**
 * Six Sigma statistics: process capability, Gage R&R (crossed, ANOVA method),
 * control-chart limits (I-MR, X̄-R, p, np, c, u), Nelson run rules and Pareto.
 * Pure functions, no I/O. Formulas follow AIAG / Montgomery conventions.
 */

import { normalCDF, normalQuantile } from './statisticalTests';
import { fTestPValue } from './regression';

// ── Helpers ─────────────────────────────────────────────────────────────────

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const sampleSD = (v: number[]) => {
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
};

/** Control-chart constants by subgroup size n (2–10). */
const CONSTANTS: Record<number, { A2: number; D3: number; D4: number; d2: number }> = {
  2: { A2: 1.88, D3: 0, D4: 3.267, d2: 1.128 },
  3: { A2: 1.023, D3: 0, D4: 2.574, d2: 1.693 },
  4: { A2: 0.729, D3: 0, D4: 2.282, d2: 2.059 },
  5: { A2: 0.577, D3: 0, D4: 2.114, d2: 2.326 },
  6: { A2: 0.483, D3: 0, D4: 2.004, d2: 2.534 },
  7: { A2: 0.419, D3: 0.076, D4: 1.924, d2: 2.704 },
  8: { A2: 0.373, D3: 0.136, D4: 1.864, d2: 2.847 },
  9: { A2: 0.337, D3: 0.184, D4: 1.816, d2: 2.97 },
  10: { A2: 0.308, D3: 0.223, D4: 1.777, d2: 3.078 },
};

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

export interface XbarRLimits {
  n: number;
  grandMean: number;
  rBar: number;
  xbarUcl: number;
  xbarLcl: number;
  rUcl: number;
  rLcl: number;
  sigmaWithin: number;
  subgroupMeans: number[];
  subgroupRanges: number[];
}

/** X̄-R chart limits for equal-size subgroups (n = 2–10). */
export function xbarRLimits(subgroups: number[][]): XbarRLimits {
  if (subgroups.length < 2) throw new Error('An X̄-R chart needs at least 2 subgroups.');
  const n = subgroups[0].length;
  if (!CONSTANTS[n]) throw new Error('Subgroups must have between 2 and 10 values each.');
  if (subgroups.some((g) => g.length !== n)) throw new Error('All subgroups must be the same size.');
  const c = CONSTANTS[n];
  const subgroupMeans = subgroups.map(mean);
  const subgroupRanges = subgroups.map((g) => Math.max(...g) - Math.min(...g));
  const grandMean = mean(subgroupMeans);
  const rBar = mean(subgroupRanges);
  return {
    n,
    grandMean,
    rBar,
    xbarUcl: grandMean + c.A2 * rBar,
    xbarLcl: grandMean - c.A2 * rBar,
    rUcl: c.D4 * rBar,
    rLcl: c.D3 * rBar,
    sigmaWithin: rBar / c.d2,
    subgroupMeans,
    subgroupRanges,
  };
}

export interface AttributeLimits {
  center: number;
  /** Per-point limits (they vary with sample size for p and u charts). */
  points: Array<{ value: number; ucl: number; lcl: number; outOfControl: boolean }>;
}

/** p chart: proportion defective with (possibly) varying sample sizes. */
export function pChart(defectives: number[], sampleSizes: number[]): AttributeLimits {
  checkPairs(defectives, sampleSizes);
  const pBar = defectives.reduce((s, x) => s + x, 0) / sampleSizes.reduce((s, x) => s + x, 0);
  return {
    center: pBar,
    points: defectives.map((d, i) => {
      const n = sampleSizes[i];
      const se = Math.sqrt((pBar * (1 - pBar)) / n);
      const value = d / n;
      const ucl = Math.min(1, pBar + 3 * se);
      const lcl = Math.max(0, pBar - 3 * se);
      return { value, ucl, lcl, outOfControl: value > ucl || value < lcl };
    }),
  };
}

/** np chart: number defective with a constant sample size. */
export function npChart(defectives: number[], sampleSize: number): AttributeLimits {
  if (defectives.length < 2 || sampleSize <= 0) throw new Error('Need at least 2 samples and a sample size above 0.');
  const pBar = defectives.reduce((s, x) => s + x, 0) / (defectives.length * sampleSize);
  const center = sampleSize * pBar;
  const se = Math.sqrt(sampleSize * pBar * (1 - pBar));
  const ucl = center + 3 * se;
  const lcl = Math.max(0, center - 3 * se);
  return { center, points: defectives.map((value) => ({ value, ucl, lcl, outOfControl: value > ucl || value < lcl })) };
}

/** c chart: count of defects per unit with constant opportunity. */
export function cChart(counts: number[]): AttributeLimits {
  if (counts.length < 2) throw new Error('Need at least 2 counts.');
  const center = mean(counts);
  const ucl = center + 3 * Math.sqrt(center);
  const lcl = Math.max(0, center - 3 * Math.sqrt(center));
  return { center, points: counts.map((value) => ({ value, ucl, lcl, outOfControl: value > ucl || value < lcl })) };
}

/** u chart: defects per unit with varying numbers of units inspected. */
export function uChart(counts: number[], units: number[]): AttributeLimits {
  checkPairs(counts, units);
  const uBar = counts.reduce((s, x) => s + x, 0) / units.reduce((s, x) => s + x, 0);
  return {
    center: uBar,
    points: counts.map((c, i) => {
      const value = c / units[i];
      const se = Math.sqrt(uBar / units[i]);
      const ucl = uBar + 3 * se;
      const lcl = Math.max(0, uBar - 3 * se);
      return { value, ucl, lcl, outOfControl: value > ucl || value < lcl };
    }),
  };
}

function checkPairs(a: number[], b: number[]) {
  if (a.length < 2) throw new Error('Need at least 2 samples.');
  if (a.length !== b.length) throw new Error('Each sample needs both a count and a sample size.');
  if (b.some((n) => !(n > 0))) throw new Error('Every sample size must be above 0.');
  if (a.some((x) => !(x >= 0))) throw new Error('Counts must be zero or more.');
}

// ── Nelson run rules ────────────────────────────────────────────────────────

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
    if (i >= 14) {
      if (z.slice(i - 14, i + 1).every((x) => Math.abs(x) < 1)) add(7, i);
    }
    if (i >= 7) {
      if (z.slice(i - 7, i + 1).every((x) => Math.abs(x) > 1)) add(8, i);
    }
  }
  return out;
}

// ── Process capability ──────────────────────────────────────────────────────

export interface CapabilityResult {
  n: number;
  mean: number;
  sigmaWithin: number;
  sigmaOverall: number;
  cp: number | null;
  cpk: number | null;
  pp: number | null;
  ppk: number | null;
  /** Expected parts per million outside spec, from the overall (long-term) distribution. */
  expectedPpm: number;
  /** Observed parts per million outside spec in the data. */
  observedPpm: number;
  /** Long-term Z (from expected PPM) and short-term sigma level (Z + 1.5 shift). */
  zLongTerm: number;
  sigmaLevel: number;
  yieldPercent: number;
}

/**
 * Capability for individual measurements. Within sigma uses the average
 * moving range (MR̄/1.128); overall sigma is the sample standard deviation.
 * Either spec limit may be omitted (one-sided).
 */
export function processCapability(values: number[], lsl: number | null, usl: number | null): CapabilityResult {
  if (values.length < 10) throw new Error('Capability needs at least 10 values.');
  if (lsl === null && usl === null) throw new Error('Enter at least one specification limit.');
  if (lsl !== null && usl !== null && !(usl > lsl)) throw new Error('The upper spec limit must be above the lower one.');
  const m = mean(values);
  const sw = imrLimits(values).sigmaWithin;
  const so = sampleSD(values);
  if (!(so > 0)) throw new Error('The values do not vary, so capability cannot be computed.');

  const two = lsl !== null && usl !== null;
  const cpu = (s: number) => (usl !== null ? (usl - m) / (3 * s) : null);
  const cpl = (s: number) => (lsl !== null ? (m - lsl) / (3 * s) : null);
  const minOf = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));

  const pAbove = usl !== null ? 1 - normalCDF((usl - m) / so) : 0;
  const pBelow = lsl !== null ? normalCDF((lsl - m) / so) : 0;
  const expectedFraction = pAbove + pBelow;
  const outside = values.filter((v) => (usl !== null && v > usl) || (lsl !== null && v < lsl)).length;
  const zLongTerm = expectedFraction > 0 ? normalQuantile(1 - Math.min(expectedFraction, 1 - 1e-15)) : 8;

  return {
    n: values.length,
    mean: m,
    sigmaWithin: sw,
    sigmaOverall: so,
    cp: two && sw > 0 ? (usl! - lsl!) / (6 * sw) : null,
    cpk: sw > 0 ? minOf(cpu(sw), cpl(sw)) : null,
    pp: two ? (usl! - lsl!) / (6 * so) : null,
    ppk: minOf(cpu(so), cpl(so)),
    expectedPpm: expectedFraction * 1e6,
    observedPpm: (outside / values.length) * 1e6,
    zLongTerm,
    sigmaLevel: zLongTerm + 1.5,
    yieldPercent: (1 - expectedFraction) * 100,
  };
}

/** Sigma level (short-term, 1.5σ shift convention) for a defect rate in DPMO. */
export function sigmaFromDpmo(dpmo: number): number {
  const p = Math.min(Math.max(dpmo / 1e6, 1e-15), 1 - 1e-15);
  return normalQuantile(1 - p) + 1.5;
}

// ── Gage R&R (crossed, ANOVA method) ────────────────────────────────────────

export interface GageRow { part: string; operator: string; value: number }

export interface GageRRResult {
  parts: number;
  operators: number;
  trials: number;
  interactionPValue: number;
  interactionIncluded: boolean;
  anova: Array<{ source: string; df: number; ss: number; ms: number; f: number | null; p: number | null }>;
  components: Array<{ source: string; variance: number; contributionPct: number; studyVarPct: number }>;
  /** % study variation (σ ratio) of total Gage R&R — the headline figure. */
  gageRRPct: number;
  repeatabilityPct: number;
  reproducibilityPct: number;
  partToPartPct: number;
  ndc: number;
  operatorMeans: Array<{ operator: string; mean: number; sd: number }>;
}

/**
 * Crossed Gage R&R. Requires a balanced study: every operator measures every
 * part the same number of times (≥ 2). The operator × part interaction is
 * pooled into repeatability when its p-value exceeds alpha (0.05, as in Minitab).
 */
export function gageRR(rows: GageRow[], alphaInteraction = 0.05): GageRRResult {
  const parts = [...new Set(rows.map((r) => r.part))];
  const ops = [...new Set(rows.map((r) => r.operator))];
  const p = parts.length;
  const o = ops.length;
  if (p < 2) throw new Error('A Gage R&R study needs at least 2 parts (5–10 is typical).');
  if (o < 2) throw new Error('A Gage R&R study needs at least 2 operators.');
  const cells = new Map<string, number[]>();
  for (const r of rows) {
    if (!Number.isFinite(r.value)) throw new Error(`A measurement for part ${r.part}, operator ${r.operator} is not a number.`);
    const k = `${r.part}\u0000${r.operator}`;
    cells.set(k, [...(cells.get(k) ?? []), r.value]);
  }
  const counts = parts.flatMap((pt) => ops.map((op) => cells.get(`${pt}\u0000${op}`)?.length ?? 0));
  const r = counts[0];
  if (counts.some((c) => c !== r)) {
    throw new Error('The study is unbalanced: every operator must measure every part the same number of times.');
  }
  if (r < 2) throw new Error('Each operator must measure each part at least twice.');

  const all = rows.map((x) => x.value);
  const grand = mean(all);
  const partMean = new Map(parts.map((pt) => [pt, mean(rows.filter((x) => x.part === pt).map((x) => x.value))]));
  const opMean = new Map(ops.map((op) => [op, mean(rows.filter((x) => x.operator === op).map((x) => x.value))]));
  const cellMean = (pt: string, op: string) => mean(cells.get(`${pt}\u0000${op}`)!);

  const ssPart = o * r * parts.reduce((s, pt) => s + (partMean.get(pt)! - grand) ** 2, 0);
  const ssOp = p * r * ops.reduce((s, op) => s + (opMean.get(op)! - grand) ** 2, 0);
  let ssInt = 0;
  for (const pt of parts) for (const op of ops) ssInt += (cellMean(pt, op) - partMean.get(pt)! - opMean.get(op)! + grand) ** 2;
  ssInt *= r;
  const ssTotal = all.reduce((s, v) => s + (v - grand) ** 2, 0);
  const ssRep = ssTotal - ssPart - ssOp - ssInt;

  const dfPart = p - 1;
  const dfOp = o - 1;
  const dfInt = (p - 1) * (o - 1);
  const dfRep = p * o * (r - 1);
  const msPart = ssPart / dfPart;
  const msOp = ssOp / dfOp;
  const msInt = ssInt / dfInt;
  const msRep = ssRep / dfRep;
  const fInt = msRep > 0 ? msInt / msRep : Infinity;
  const pInt = fTestPValue(fInt, dfInt, dfRep);
  const keepInteraction = pInt <= alphaInteraction;

  let varRep: number;
  let varInt = 0;
  let varOp: number;
  let varPart: number;
  let anova: GageRRResult['anova'];
  if (keepInteraction) {
    varRep = msRep;
    varInt = Math.max(0, (msInt - msRep) / r);
    varOp = Math.max(0, (msOp - msInt) / (p * r));
    varPart = Math.max(0, (msPart - msInt) / (o * r));
    anova = [
      { source: 'Part', df: dfPart, ss: ssPart, ms: msPart, f: msPart / msInt, p: fTestPValue(msPart / msInt, dfPart, dfInt) },
      { source: 'Operator', df: dfOp, ss: ssOp, ms: msOp, f: msOp / msInt, p: fTestPValue(msOp / msInt, dfOp, dfInt) },
      { source: 'Part × Operator', df: dfInt, ss: ssInt, ms: msInt, f: fInt, p: pInt },
      { source: 'Repeatability', df: dfRep, ss: ssRep, ms: msRep, f: null, p: null },
      { source: 'Total', df: p * o * r - 1, ss: ssTotal, ms: ssTotal / (p * o * r - 1), f: null, p: null },
    ];
  } else {
    const dfPooled = dfInt + dfRep;
    const msPooled = (ssInt + ssRep) / dfPooled;
    varRep = msPooled;
    varOp = Math.max(0, (msOp - msPooled) / (p * r));
    varPart = Math.max(0, (msPart - msPooled) / (o * r));
    anova = [
      { source: 'Part', df: dfPart, ss: ssPart, ms: msPart, f: msPart / msPooled, p: fTestPValue(msPart / msPooled, dfPart, dfPooled) },
      { source: 'Operator', df: dfOp, ss: ssOp, ms: msOp, f: msOp / msPooled, p: fTestPValue(msOp / msPooled, dfOp, dfPooled) },
      { source: 'Repeatability', df: dfPooled, ss: ssInt + ssRep, ms: msPooled, f: null, p: null },
      { source: 'Total', df: p * o * r - 1, ss: ssTotal, ms: ssTotal / (p * o * r - 1), f: null, p: null },
    ];
  }

  const varRepro = varOp + varInt;
  const varGRR = varRep + varRepro;
  const varTotal = varGRR + varPart;
  if (!(varTotal > 0)) throw new Error('The measurements do not vary, so the study cannot be analysed.');
  const comp = (source: string, v: number) => ({
    source,
    variance: v,
    contributionPct: (v / varTotal) * 100,
    studyVarPct: Math.sqrt(v / varTotal) * 100,
  });
  const components = [
    comp('Total Gage R&R', varGRR),
    comp('Repeatability', varRep),
    comp('Reproducibility', varRepro),
    comp('Operator', varOp),
    ...(keepInteraction ? [comp('Operator × Part', varInt)] : []),
    comp('Part-to-Part', varPart),
    comp('Total Variation', varTotal),
  ];

  return {
    parts: p,
    operators: o,
    trials: r,
    interactionPValue: pInt,
    interactionIncluded: keepInteraction,
    anova,
    components,
    gageRRPct: Math.sqrt(varGRR / varTotal) * 100,
    repeatabilityPct: Math.sqrt(varRep / varTotal) * 100,
    reproducibilityPct: Math.sqrt(varRepro / varTotal) * 100,
    partToPartPct: Math.sqrt(varPart / varTotal) * 100,
    ndc: varGRR > 0 ? Math.max(0, Math.floor(1.41 * Math.sqrt(varPart / varGRR))) : Infinity,
    operatorMeans: ops.map((op) => {
      const v = rows.filter((x) => x.operator === op).map((x) => x.value);
      return { operator: op, mean: mean(v), sd: sampleSD(v) };
    }),
  };
}

/** Parse "Part, Operator, Measurement" rows from pasted CSV/TSV text (header optional). */
export function parseGageRows(text: string): GageRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: GageRow[] = [];
  for (const [i, line] of lines.entries()) {
    const cols = line.split(/[,\t;]/).map((c) => c.trim());
    if (cols.length < 3) throw new Error(`Line ${i + 1} needs three values: part, operator, measurement.`);
    const value = Number(cols[2]);
    if (i === 0 && !Number.isFinite(value)) continue; // header
    if (!Number.isFinite(value)) throw new Error(`Line ${i + 1}: "${cols[2]}" is not a number.`);
    rows.push({ part: cols[0], operator: cols[1], value });
  }
  return rows;
}

// ── Pareto ──────────────────────────────────────────────────────────────────

export interface ParetoRow { category: string; count: number; percent: number; cumulativePercent: number; vitalFew: boolean }

/** Sort categories by count and mark the "vital few" that reach 80% cumulatively. */
export function pareto(items: Array<{ category: string; count: number }>): ParetoRow[] {
  const clean = items.filter((i) => i.category.trim() && i.count > 0);
  const total = clean.reduce((s, i) => s + i.count, 0);
  if (!total) return [];
  let cum = 0;
  let reached = false;
  return [...clean]
    .sort((a, b) => b.count - a.count)
    .map((i) => {
      const percent = (i.count / total) * 100;
      const before = cum;
      cum += percent;
      const vitalFew = !reached; // include the category that crosses 80%
      if (before < 80 && cum >= 80) reached = true;
      return { category: i.category, count: i.count, percent, cumulativePercent: cum, vitalFew };
    });
}

/** Count category values in a column of row objects. */
export function countColumn(rows: Array<Record<string, unknown>>, column: string) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const v = String(r[column] ?? '').trim();
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()].map(([category, count]) => ({ category, count }));
}
