// Root-cause assistant: which metrics move with a target metric, and which
// move first.
//
// For each candidate metric and each lag (candidate leading the target by 0..k
// periods), it correlates period-to-period CHANGES, not levels: two metrics
// that both drift upward would otherwise look related. The usual daily or
// weekly rhythm is removed first (hour-of-day / day-of-week averages), so
// metrics that all peak at noon aren't linked just by the clock. Significance accounts
// for autocorrelation (an effective sample size from each series' lag-1
// autocorrelation), the best lag's p-value is corrected for trying several
// lags, and the list is corrected for testing many metrics (Benjamini–
// Hochberg). The result is evidence for the team to judge: correlation is
// not causation, so every driver is a candidate cause until confirmed.
import { fTestPValue, tTestPValue } from './stats.ts';

export type Grain = 'day' | 'hour' | 'week';
export type FishboneCategory = 'People' | 'Process' | 'Equipment' | 'Materials' | 'Environment' | 'Management' | 'Measurement';

export interface SeriesInput {
  id: string;
  name: string;
  unit: string | null;
  readings: Array<{ value: number; timestamp: string }>;
}

export interface Driver {
  id: string;
  name: string;
  /** Periods the driver leads the target by (0 = same period). */
  lag: number;
  grain: Grain;
  /** Correlation of changes at the best lag (−1..1). */
  r: number;
  /** p-value at the best lag, corrected for the lags tried. */
  p: number;
  /** Benjamini–Hochberg adjusted p across all candidates. */
  q: number;
  n: number;
  sameDirection: boolean;
  category: FishboneCategory;
  /** One plain sentence for people. */
  evidence: string;
}

export interface DriverResult {
  grain: Grain | null;
  drivers: Driver[];
  tested: number;
  /** Why nothing could be tested, when that happens. */
  reason?: string;
}

const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** Weeks start on Monday (the epoch was a Thursday). */
const WEEK_OFFSET = 4 * DAY;
const SIZE: Record<Grain, number> = { hour: HOUR, day: DAY, week: WEEK };
/** Start of the hour, day or (Monday) week that t falls in. */
export const bucketStart = (t: number, g: Grain) =>
  g === 'week' ? Math.floor((t - WEEK_OFFSET) / WEEK) * WEEK + WEEK_OFFSET : Math.floor(t / SIZE[g]) * SIZE[g];
export const MAX_LAG: Record<Grain, number> = { day: 7, hour: 6, week: 4 };
const MIN_PAIRS = 10;
export const Q_THRESHOLD = 0.1;
/** Share of a metric's period-to-period movement that must remain once its rhythm is removed. */
const MIN_RESIDUAL_SHARE = 0.05;

const variance = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1);
};

/**
 * A metric's changes after removing its rhythm, or null when too little is
 * left to test: (almost) all of its movement is the regular rhythm, or most
 * changes are exactly zero (a repeating pattern).
 */
function usableChanges(raw: Map<number, number>, grain: Grain, size: number): Map<number, number> | null {
  const rawChanges = [...changes(raw, size).values()];
  const dx = changes(deseasonalize(raw, grain), size);
  const vals = [...dx.values()];
  if (vals.length < MIN_PAIRS) return null;
  const nonZero = vals.filter((v) => Math.abs(v) > 1e-9).length;
  if (nonZero < Math.max(MIN_PAIRS, vals.length / 2)) return null;
  const rv = variance(rawChanges);
  if (rv > 0 && variance(vals) / rv < MIN_RESIDUAL_SHARE) return null;
  return dx;
}

/** Means per day or hour, keyed by bucket start (ms). */
export function bucketMeans(readings: SeriesInput['readings'], grain: Grain): Map<number, number> {
  const acc = new Map<number, { s: number; n: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp), v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    const k = bucketStart(t, grain);
    const e = acc.get(k) ?? { s: 0, n: 0 };
    e.s += v; e.n++;
    acc.set(k, e);
  }
  return new Map([...acc].map(([k, e]) => [k, e.s / e.n]));
}

/**
 * Removes the usual rhythm: each value minus the average for its hour of day
 * (hourly data, with 3+ days) or day of week (daily data, with 3+ weeks) —
 * only when that rhythm is really there (one-way ANOVA across the slots,
 * p < 0.01); removing a rhythm that isn't there only adds noise.
 */
export function deseasonalize(series: Map<number, number>, grain: Grain): Map<number, number> {
  // Weekly data has no within-week rhythm; a yearly one would need years of data.
  if (grain === 'week') return series;
  const slot = (t: number) => (grain === 'hour' ? new Date(t).getUTCHours() : new Date(t).getUTCDay());
  const span = series.size ? (Math.max(...series.keys()) - Math.min(...series.keys())) / DAY : 0;
  if (span < (grain === 'hour' ? 3 : 21)) return series;
  const acc = new Map<number, { s: number; n: number }>();
  for (const [t, v] of series) {
    const e = acc.get(slot(t)) ?? { s: 0, n: 0 };
    e.s += v; e.n++;
    acc.set(slot(t), e);
  }
  // Is there a rhythm? One-way ANOVA of the values across slots.
  const all = [...series.values()];
  const grand = all.reduce((a, b) => a + b, 0) / all.length;
  let ssb = 0, ssw = 0;
  for (const [t, v] of series) {
    const e = acc.get(slot(t))!;
    ssw += (v - e.s / e.n) ** 2;
  }
  for (const e of acc.values()) ssb += e.n * (e.s / e.n - grand) ** 2;
  const k = acc.size, n = all.length;
  if (k < 2 || n - k < 2) return series;
  const f = ssw > 0 ? (ssb / (k - 1)) / (ssw / (n - k)) : Infinity;
  if (fTestPValue(f, k - 1, n - k) >= 0.01) return series;

  const out = new Map<number, number>();
  for (const [t, v] of series) {
    const e = acc.get(slot(t))!;
    out.set(t, e.n >= 2 ? v - e.s / e.n : v);
  }
  return out;
}

/** Changes between consecutive buckets (only where the previous bucket exists). */
function changes(series: Map<number, number>, size: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const [t, v] of series) {
    const prev = series.get(t - size);
    if (prev !== undefined) out.set(t, v - prev);
  }
  return out;
}

function pearson(x: number[], y: number[]): number {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

function lag1(xs: number[]): number {
  return xs.length > 3 ? pearson(xs.slice(0, -1), xs.slice(1)) : 0;
}

/** p-value for a correlation with an autocorrelation-adjusted sample size. */
function correlationP(r: number, n: number, rhoX: number, rhoY: number): { p: number; nEff: number } {
  const k = Math.max(-0.9, Math.min(0.9, rhoX * rhoY));
  const nEff = Math.max(3, Math.min(n, n * (1 - k) / (1 + k)));
  const rr = Math.min(0.999999, Math.abs(r));
  const t = rr * Math.sqrt((nEff - 2) / (1 - rr * rr));
  return { p: tTestPValue(t, nEff - 2), nEff };
}

/** Benjamini–Hochberg adjusted p-values (same order as input). */
export function benjaminiHochberg(ps: number[]): number[] {
  const m = ps.length;
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m);
  let min = 1;
  for (let k = m - 1; k >= 0; k--) {
    min = Math.min(min, (order[k].p * m) / (k + 1));
    q[order[k].i] = Math.min(1, min);
  }
  return q;
}

/** Best fishbone category for a metric, from its name. */
export function categorize(name: string): FishboneCategory {
  const n = name.toLowerCase();
  if (/staff|nurse|utili[sz]ation|overtime|shift|headcount|absence|sick|turnover|training|physician|provider/.test(n)) return 'People';
  if (/equipment|device|uptime|downtime|bed|machine|system|scanner|outage/.test(n)) return 'Equipment';
  if (/supply|supplies|stock|medication|drug|material|inventory/.test(n)) return 'Materials';
  if (/arriv|volume|census|demand|admission|visits|weather|season|referral/.test(n)) return 'Environment';
  if (/budget|policy|approval|staffing plan|schedule adherence/.test(n)) return 'Management';
  if (/data quality|accuracy|error rate|missing|documentation/.test(n)) return 'Measurement';
  return 'Process';
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Ranks candidate drivers of `target` among `candidates`. */
export function findDrivers(target: SeriesInput, candidates: SeriesInput[], opts: { grain?: Grain } = {}): DriverResult {
  // Pick the grain: days when there are enough consecutive days, else hours,
  // else weeks (weekly feeds such as public-health data).
  const pick = (g: Grain) => {
    const t = bucketMeans(target.readings, g);
    return { g, t, n: changes(t, SIZE[g]).size };
  };
  let chosen = opts.grain ? pick(opts.grain) : pick('day');
  if (!opts.grain && chosen.n < MIN_PAIRS + MAX_LAG.day) {
    const hourly = pick('hour');
    if (hourly.n > chosen.n) chosen = hourly;
  }
  if (!opts.grain && chosen.n < MIN_PAIRS + MAX_LAG[chosen.g]) {
    const weekly = pick('week');
    if (weekly.n > chosen.n) chosen = weekly;
  }
  const { g: grain, t: targetMeans } = chosen;
  const size = SIZE[grain];
  if (changes(targetMeans, size).size < MIN_PAIRS) {
    return { grain: null, drivers: [], tested: 0, reason: `${target.name} needs at least ${MIN_PAIRS + 1} days, hours or weeks of readings in a row to look for drivers.` };
  }
  const dy = usableChanges(targetMeans, grain, size);
  if (!dy) {
    return {
      grain, drivers: [], tested: 0,
      reason: `Almost all of ${target.name}'s movement is ${grain === 'week' ? 'one fixed pattern' : `its regular ${grain === 'hour' ? 'time-of-day' : 'day-of-week'} pattern`}, repeated with little variation. Once that is removed there's too little left to link to other metrics. This is typical of sample or simulated data; real data usually varies more.`,
    };
  }

  const raw: Array<Omit<Driver, 'q' | 'evidence' | 'category'>> = [];
  for (const c of candidates) {
    if (c.id === target.id) continue;
    const dx = usableChanges(bucketMeans(c.readings, grain), grain, size);
    if (!dx) continue;
    let best: { lag: number; r: number; p: number; n: number } | null = null;
    let lagsTried = 0;
    for (let lag = 0; lag <= MAX_LAG[grain]; lag++) {
      const xs: number[] = [], ys: number[] = [];
      for (const [t, y] of dy) {
        const x = dx.get(t - lag * size);
        if (x !== undefined) { xs.push(x); ys.push(y); }
      }
      if (xs.length < MIN_PAIRS) continue;
      lagsTried++;
      const r = pearson(xs, ys);
      const { p } = correlationP(r, xs.length, lag1(xs), lag1(ys));
      if (!best || p < best.p) best = { lag, r, p, n: xs.length };
    }
    if (!best) continue;
    raw.push({
      id: c.id, name: c.name, lag: best.lag, grain, r: best.r,
      p: Math.min(1, best.p * lagsTried), // searched several lags
      n: best.n, sameDirection: best.r > 0,
    });
  }

  const q = benjaminiHochberg(raw.map((d) => d.p));
  const unitWord = grain;
  const drivers: Driver[] = raw
    .map((d, i) => {
      const strength = Math.abs(d.r) >= 0.7 ? 'strongly' : Math.abs(d.r) >= 0.4 ? 'clearly' : 'slightly';
      const when = d.lag === 0 ? `in the same ${unitWord}` : `${plural(d.lag, unitWord)} later`;
      const pTxt = d.p < 0.001 ? 'p < 0.001' : `p = ${d.p.toFixed(3)}`;
      return {
        ...d, q: q[i], category: categorize(d.name),
        evidence: `When ${d.name} rises, ${target.name} ${strength} tends to ${d.sameDirection ? 'rise' : 'fall'} ${when} (r = ${d.r.toFixed(2)}, ${pTxt}, ${plural(d.n, unitWord)} of changes).`,
      };
    })
    .filter((d) => d.q < Q_THRESHOLD)
    .sort((a, b) => a.q - b.q || Math.abs(b.r) - Math.abs(a.r));

  return { grain, drivers, tested: raw.length };
}

/** Fishbone categories, in the order the Root Cause page shows them. */
export const FISHBONE_ORDER: FishboneCategory[] = ['People', 'Process', 'Equipment', 'Materials', 'Environment', 'Management', 'Measurement'];
const COLORS = ['#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', '#EF4444', '#64748B'];

/** A fishbone draft (root_cause_analyses.categories) from confirmed drivers. */
export function fishboneFromDrivers(confirmed: Driver[]) {
  return FISHBONE_ORDER.map((name, i) => ({
    name,
    color: COLORS[i],
    causes: confirmed.filter((d) => d.category === name).map((d) => ({
      id: `driver-${d.id}`,
      category: name,
      title: d.lag ? `${d.name} (leads by ${plural(d.lag, d.grain)})` : d.name,
      description: d.evidence,
      evidence: d.evidence,
      impact: Math.max(1, Math.min(10, Math.round(Math.abs(d.r) * 10))),
      likelihood: d.q < 0.01 ? 9 : d.q < 0.05 ? 7 : 5,
      validated: true,
      metric_id: d.id,
    })),
  }));
}
