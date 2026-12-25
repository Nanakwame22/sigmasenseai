// Early warning agent: spots metrics heading for trouble before an alert
// fires, while there is still time to act.
//
//   1. On course to cross a limit: a clear, steady trend (not noise) that,
//      if it continues, crosses the metric's upper or lower threshold within
//      the horizon (two weeks for daily data, two days for hourly data,
//      eight weeks for weekly data).
//   2. Sustained shift: the last several periods are all on the bad side of
//      the metric's usual level, which often comes before a breach.
//   3. Out of statistical control: a recent point beyond the process's own
//      3-sigma control limits, or 2 of 3 beyond 2 sigma, on the bad side
//      (Nelson rules 1 and 5, I-MR limits from the earlier data). Catches a
//      sudden jump that is unusual for this process even inside its limits.
//
// Only metrics with live data are checked (stopped feeds are the data
// steward's job), and only while the metric is still inside its limits
// (breaches are what alerts are for). One notice per metric and direction
// per week. When a crossing is close, it also proposes an action item to
// look into it. Pure: takes rows, returns findings. No AI model is involved.
import { isoWeek, lowerIsBetter, type Finding } from './followThrough.ts';
import { typicalGap } from './steward.ts';
import { imrLimits, nelsonRules } from '../_shared/stats.ts';
import { bucketStart } from '../_shared/drivers.ts';

export interface WarningMetric {
  id: string;
  name: string;
  unit: string | null;
  target_value: number | null;
  baseline_value: number | null;
  upper_threshold: number | null;
  lower_threshold: number | null;
  /** Readings from roughly the last month, any order. */
  readings: Array<{ value: number; timestamp: string }>;
}

const HOUR = 3_600_000;
const DAY = 86_400_000;
/** Feeds faster than this are bucketed by hour... */
const HOURLY_BELOW = 6 * HOUR;
/** ...slower than this by week (e.g. public-health data), else by day. */
const WEEKLY_FROM = 3.5 * DAY;
const MIN_BUCKETS = 8;
const TREND_WINDOW = { day: 14, hour: 48, week: 12 };
const HORIZON = { day: 14, hour: 48, week: 8 };
/** Trend must be this many standard errors from flat... */
const MIN_T = 3;
/** ...and explain at least this share of the variation. */
const MIN_R2 = 0.5;
const SHIFT_RUN = { day: 7, hour: 12, week: 7 };
/** Crossing within this share of the horizon is urgent. */
const URGENT_SHARE = 1 / 3;

type Grain = 'day' | 'hour' | 'week';
const SIZE: Record<Grain, number> = { hour: HOUR, day: DAY, week: 7 * DAY };

/** Means per hour, day or week, oldest first, with each bucket's start time and latest reading time. */
export function buckets(readings: WarningMetric['readings'], grain: Grain) {
  const by = new Map<number, { sum: number; n: number; last: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp), v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    const k = bucketStart(t, grain);
    const e = by.get(k) ?? { sum: 0, n: 0, last: t };
    e.sum += v; e.n++; e.last = Math.max(e.last, t);
    by.set(k, e);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([t, e]) => ({ t, v: e.sum / e.n, last: e.last }));
}

/** Least-squares line through (x, y), with slope t-statistic and R². */
export function fitLine(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
  if (sxx === 0) return { slope: 0, intercept: my, t: 0, r2: 0 };
  const slope = sxy / sxx, intercept = my - slope * mx;
  const sse = Math.max(0, syy - slope * sxy);
  const r2 = syy > 0 ? 1 - sse / syy : 0;
  const se = n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : Infinity;
  const t = se === 0 ? (slope === 0 ? 0 : Infinity) : Math.abs(slope) / se;
  return { slope, intercept, t, r2 };
}

const fmtNum = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3))));
const withUnit = (v: number, unit: string | null) => {
  const u = (unit ?? '').trim();
  return u === '%' ? `${fmtNum(v)}%` : u ? `${fmtNum(v)} ${u}` : fmtNum(v);
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function earlyWarnings(metrics: WarningMetric[], nowMs: number): Finding[] {
  const findings: Finding[] = [];
  const week = isoWeek(new Date(nowMs));

  for (const m of metrics) {
    const upper = m.upper_threshold === null ? null : Number(m.upper_threshold);
    const lower = m.lower_threshold === null ? null : Number(m.lower_threshold);
    const hasLimits = Number.isFinite(upper ?? NaN) || Number.isFinite(lower ?? NaN);
    const direction = lowerIsBetter(m); // true: rising is bad
    if (!hasLimits && direction === null) continue;
    if (!m.readings.length) continue;

    // Live data only.
    const gap = typicalGap(m.readings);
    const latest = Math.max(...m.readings.map((r) => Date.parse(r.timestamp)).filter(Number.isFinite));
    if (gap === null || nowMs - latest > Math.max(3 * gap, 2 * DAY)) continue;

    const grain: Grain = gap < HOURLY_BELOW ? 'hour' : gap >= WEEKLY_FROM ? 'week' : 'day';
    const series = buckets(m.readings, grain);
    if (series.length < MIN_BUCKETS) continue;
    const size = SIZE[grain];
    const unitWord = grain;
    const current = series[series.length - 1].v;

    // Already outside a limit: alerts deal with it.
    if ((upper !== null && Number.isFinite(upper) && current > upper) || (lower !== null && Number.isFinite(lower) && current < lower)) continue;

    // 1. Trend toward a limit.
    const win = series.slice(-TREND_WINDOW[grain]);
    const xs = win.map((b) => (b.t - win[0].t) / size), ys = win.map((b) => b.v);
    const fit = win.length >= MIN_BUCKETS ? fitLine(xs, ys) : null;
    let warned = false;
    if (fit && fit.t >= MIN_T && fit.r2 >= MIN_R2 && fit.slope !== 0) {
      const rising = fit.slope > 0;
      const limit = rising ? upper : lower;
      const nowX = xs[xs.length - 1];
      const fitted = fit.intercept + fit.slope * nowX;
      if (limit !== null && Number.isFinite(limit) && (rising ? fitted < limit : fitted > limit)) {
        const steps = (limit - fitted) / fit.slope;
        if (steps > 0 && steps <= HORIZON[grain]) {
          const eta = Math.max(1, Math.round(steps));
          const urgent = steps <= HORIZON[grain] * URGENT_SHARE;
          const side = rising ? 'upper' : 'lower';
          const perStep = `${rising ? '+' : ''}${fmtNum(fit.slope)}${(m.unit ?? '').trim() === '%' ? ' points' : ''} per ${unitWord}`;
          const description =
            `${m.name} has been ${rising ? 'rising' : 'falling'} steadily for the last ${plural(win.length, unitWord)} ` +
            `(${perStep}) and is now about ${withUnit(fitted, m.unit)}. If that continues it will cross its ${side} limit of ` +
            `${withUnit(limit, m.unit)} in about ${plural(eta, unitWord)}.\n\nLook at what changed when the trend started, while there is still time before an alert fires.`;
          findings.push({
            kind: 'notice',
            title: `${m.name} is on course to cross its ${side} limit in about ${plural(eta, unitWord)}`,
            description,
            rationale: `The trend is steady (it explains ${Math.round(fit.r2 * 100)}% of the variation), not ${grain === 'hour' ? 'hour-to-hour' : grain === 'week' ? 'week-to-week' : 'day-to-day'} noise.`,
            priority: urgent ? 'high' : 'medium',
            dedupe_key: `early-trend:${m.id}:${side}:${week}`,
            subject_id: m.id,
            subject_table: 'metrics',
            payload: { metric_id: m.id, limit, side, eta, grain, slope: fit.slope },
          });
          if (urgent) {
            findings.push({
              kind: 'create_action_item',
              title: `Look into the ${rising ? 'rise' : 'fall'} in ${m.name}`,
              description: `${m.name} is heading for its ${side} limit of ${withUnit(limit, m.unit)} in about ${plural(eta, unitWord)}. Find what changed and act before it crosses.`,
              rationale: 'A crossing this close is worth an owner now rather than after the alert.',
              priority: 'high',
              dedupe_key: `early-action:${m.id}:${side}:${week}`,
              subject_id: m.id,
              subject_table: 'metrics',
              payload: { metric_id: m.id, due_in_days: grain === 'day' ? Math.max(1, Math.min(7, eta - 1)) : grain === 'week' ? 7 : 1 },
            });
          }
          warned = true;
        }
      }
    }
    if (warned) continue;

    // 2. Sustained shift to the bad side of the usual level.
    const run = SHIFT_RUN[grain];
    if (series.length < run * 2) continue;
    const before = series.slice(0, -run).map((b) => b.v);
    const recent = series.slice(-run).map((b) => b.v);
    const usual = [...before].sort((a, b) => a - b)[Math.floor(before.length / 2)];
    const badUp = direction === true || (direction === null && upper !== null && lower === null);
    const badDown = direction === false || (direction === null && lower !== null && upper === null);
    const allAbove = recent.every((v) => v > usual), allBelow = recent.every((v) => v < usual);
    const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
    // Ignore tiny shifts: at least half the spread of the earlier values.
    const spread = Math.sqrt(before.reduce((a, v) => a + (v - usual) ** 2, 0) / before.length);
    const shifted = ((allAbove && badUp) || (allBelow && badDown)) && !(spread > 0 && Math.abs(mean - usual) < 0.5 * spread);
    if (shifted) {
      const up = allAbove;
      findings.push({
        kind: 'notice',
        title: `${m.name} has been ${up ? 'higher' : 'lower'} than usual for ${plural(run, unitWord)}`,
        description:
          `Every one of the last ${plural(run, unitWord)} has been ${up ? 'above' : 'below'} its usual level of ${withUnit(usual, m.unit)} ` +
          `(average ${withUnit(mean, m.unit)}). A run like this usually means something changed in the process, even before any limit is crossed.`,
        rationale: `${run} periods in a row on one side of the usual level is very unlikely by chance (under 1%).`,
        priority: 'medium',
        dedupe_key: `early-shift:${m.id}:${up ? 'up' : 'down'}:${week}`,
        subject_id: m.id,
        subject_table: 'metrics',
        payload: { metric_id: m.id, usual, recent_mean: mean, grain, run },
      });
      continue;
    }

    // 3. Out of statistical control: control limits from the earlier data,
    // Nelson rules 1 and 5 on the recent points, bad side only.
    if (before.length < MIN_BUCKETS || (!badUp && !badDown)) continue;
    const lim = imrLimits(before);
    if (!(lim.sigmaWithin > 0)) continue;
    const values = series.map((b) => b.v);
    const firstRecent = values.length - run;
    const signal = nelsonRules(values, lim.center, lim.sigmaWithin)
      .filter((v) => (v.rule === 1 || v.rule === 5) && v.index >= firstRecent)
      .map((v) => ({ ...v, up: values[v.index] > lim.center }))
      .filter((v) => (v.up && badUp) || (!v.up && badDown))
      .sort((a, b) => a.rule - b.rule || b.index - a.index)[0];
    if (!signal) continue;
    const point = series[signal.index];
    const when = grain === 'week'
      ? `the week to ${new Date(point.last).toISOString().slice(0, 10)}`
      : new Date(point.t).toISOString().slice(0, grain === 'day' ? 10 : 13).replace('T', ' ') + (grain === 'hour' ? ':00' : '');
    const bound = signal.up ? lim.ucl : lim.lcl;
    const what = signal.rule === 1
      ? `${grain === 'week' ? 'In' : 'On'} ${when} it reached ${withUnit(point.v, m.unit)}, beyond its control limit of ${withUnit(bound, m.unit)}`
      : `Two of the three ${unitWord}s ${grain === 'week' ? `to ${new Date(point.last).toISOString().slice(0, 10)}` : `up to ${when}`} were more than 2 sigma ${signal.up ? 'above' : 'below'} its usual level (latest ${withUnit(point.v, m.unit)})`;
    findings.push({
      kind: 'notice',
      title: `${m.name} is out of statistical control`,
      description:
        `${what}. Its control limits, from the earlier ${plural(before.length, unitWord)}, are ${withUnit(lim.lcl, m.unit)} to ${withUnit(lim.ucl, m.unit)} ` +
        `around a center of ${withUnit(lim.center, m.unit)}.\n\nA point like this has a special cause: find what was different at that time (staffing, volume, a system change, a data error) before it repeats.`,
      rationale: signal.rule === 1
        ? 'A point beyond 3 sigma happens by chance about 3 times in 1,000 for a stable process.'
        : 'Two of three points beyond 2 sigma on one side happens by chance under 1% of the time for a stable process.',
      priority: signal.rule === 1 ? 'medium' : 'low',
      dedupe_key: `early-spc:${m.id}:${signal.up ? 'up' : 'down'}:${week}`,
      subject_id: m.id,
      subject_table: 'metrics',
      payload: { metric_id: m.id, rule: signal.rule, center: lim.center, ucl: lim.ucl, lcl: lim.lcl, value: point.v, at: point.t, grain },
    });
  }
  return findings;
}
