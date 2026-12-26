// Follow-through agent: closes the loop on improvement work.
//
//   - Overdue action items: one notice per item per week (or one summary
//     when more than five are overdue), naming the owner, or saying there is
//     none.
//   - Completed action items linked to a metric: three weeks after the fix,
//     compares the metric's daily averages for the 4 weeks before completion
//     with weeks 2-6 after it, using a significance test (Welch's t-test, or
//     Mann-Whitney for skewed data), so noise is not mistaken for a result.
//     Weekly feeds (e.g. CDC data, published about two weeks late) use weekly
//     averages over 12 weeks either side instead, judged eight weeks on.
//     If it improved, says so; if it did not, or got worse, proposes
//     reopening the item. Items with no linked metric get one
//     notice asking for one.
//
// Pure: takes rows, returns findings. The run-agents function reads the rows
// and stores the findings as inbox items. No AI model is involved.

import { beforeAfter, type BeforeAfterResult } from '../_shared/stats.ts';
import { bucketStart } from '../_shared/drivers.ts';

export interface ActionItemRow {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  due_date: string | null;
  completed_at: string | null;
  updated_at: string | null;
  related_metric_id: string | null;
  assignee: string | null;
}

export interface MetricRow {
  id: string;
  name: string;
  unit: string | null;
  target_value: number | null;
  baseline_value: number | null;
}

export interface Reading {
  value: number;
  timestamp: string;
}

/** One inbox item an agent wants to file. */
export interface Finding {
  kind: 'notice' | 'reopen_action_item' | 'dismiss_alerts' | 'set_cpi_mapping' | 'advance_project_phase' | 'create_action_item' | 'create_control_plan' | 'reopen_project';
  title: string;
  description: string;
  rationale: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  dedupe_key: string;
  subject_id: string | null;
  /** Table subject_id points at; defaults to action_items. */
  subject_table?: string;
  payload: Record<string, unknown>;
}

const DAY = 86_400_000;
const OPEN = ['open', 'in_progress', 'blocked'];
/** Wait this long after completion before judging a fix. */
export const SETTLE_DAYS = 21;
/** Stop checking items completed longer ago than this. */
export const LOOKBACK_DAYS = 120;
/** Items on weekly metrics are checked for longer, since their windows are longer. */
export const WEEKLY_LOOKBACK_DAYS = 180;
const MIN_PERIODS = 5;

export type Cadence = 'day' | 'week';
/** A feed whose readings are usually this far apart or more is weekly. */
export const WEEKLY_FROM = 3.5 * DAY;

/** How each cadence is judged. Days are counted from completion. */
export const WINDOWS: Record<Cadence, { before: number; afterStart: number; afterEnd: number; settle: number; waitForData: number; lookback: number; span: string }> = {
  day: { before: 28, afterStart: 7, afterEnd: 42, settle: SETTLE_DAYS, waitForData: 60, lookback: LOOKBACK_DAYS, span: '4 weeks' },
  // 5 weekly readings after the first week, plus about two weeks of reporting lag.
  week: { before: 84, afterStart: 7, afterEnd: 91, settle: 56, waitForData: 120, lookback: WEEKLY_LOOKBACK_DAYS, span: '12 weeks' },
};

/** Daily unless readings typically arrive about a week or more apart. */
export function cadenceOf(readings: Array<{ timestamp: string }>): Cadence {
  const ts = [...new Set(readings.map((r) => Date.parse(r.timestamp)).filter(Number.isFinite))].sort((a, b) => a - b);
  if (ts.length < 3) return 'day';
  const gaps = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
  const mid = gaps.length / 2;
  const median = gaps.length % 2 ? gaps[Math.floor(mid)] : (gaps[mid - 1] + gaps[mid]) / 2;
  return median >= WEEKLY_FROM ? 'week' : 'day';
}
const MAX_SEPARATE_OVERDUE = 5;

/** ISO week like 2026-W52, so overdue reminders repeat at most weekly. */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / DAY + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

// Same word lists as ai-assist's lowerIsBetter, so both agree on direction.
const LOWER_STRONG = ['risk', 'wait', 'delay', 'defect', 'error', 'readmission', 'no-show', 'no show', 'cost', 'incident', 'injury', 'length of stay', 'backlog', 'scrap', 'rework', 'turnaround', 'overdue', 'left without', 'leave without', 'complaint', 'fall', 'infection', 'mortality', 'denial'];
const HIGHER = ['satisfaction', 'yield', 'utilization', 'throughput', 'compliance', 'adherence', 'revenue', 'productivity', 'on-time', 'on time', 'accuracy', 'uptime', 'availability', 'quality score', 'nps'];
const LOWER_WEAK = ['rate', 'time', 'minutes', 'hours', 'days'];

/** true = lower is better, false = higher is better, null = can't tell. */
export function lowerIsBetter(metric: Pick<MetricRow, 'name' | 'target_value' | 'baseline_value'>): boolean | null {
  const t = Number(metric.target_value), b = Number(metric.baseline_value);
  if (metric.target_value != null && metric.baseline_value != null && Number.isFinite(t) && Number.isFinite(b) && t !== b) return t < b;
  const n = metric.name.toLowerCase();
  if (LOWER_STRONG.some((w) => n.includes(w))) return true;
  if (HIGHER.some((w) => n.includes(w))) return false;
  if (LOWER_WEAK.some((w) => n.includes(w))) return true;
  return null;
}

/** Mean per day (UTC) or per Monday-start week, for readings in [from, to). */
export function periodMeans(readings: Array<{ value: number; timestamp: string }>, from: number, to: number, cadence: Cadence): number[] {
  const by = new Map<number, { sum: number; n: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp);
    const v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v) || t < from || t >= to) continue;
    const k = bucketStart(t, cadence);
    const e = by.get(k) ?? { sum: 0, n: 0 };
    e.sum += v; e.n++;
    by.set(k, e);
  }
  return [...by.values()].map((e) => e.sum / e.n);
}

const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface EffectResult extends Omit<BeforeAfterResult, 'n1' | 'n2'> {
  cadence: Cadence;
  /** Days (or weeks, for weekly feeds) with data before and after. */
  beforeN: number;
  afterN: number;
}

/** Compare the metric before and after the item was completed. */
export function measureEffect(metric: MetricRow, readings: Reading[], completedMs: number, nowMs: number, cadence: Cadence = cadenceOf(readings)): EffectResult {
  const w = WINDOWS[cadence];
  const before = periodMeans(readings, completedMs - w.before * DAY, completedMs, cadence);
  const after = periodMeans(readings, completedMs + w.afterStart * DAY, Math.min(completedMs + w.afterEnd * DAY, nowMs), cadence);
  const { n1, n2, ...r } = beforeAfter(before, after, { lowerIsBetter: lowerIsBetter(metric), minN: MIN_PERIODS });
  return { ...r, cadence, beforeN: n1, afterN: n2 };
}

export function reviewActionItems(
  items: ActionItemRow[],
  metrics: Map<string, MetricRow>,
  readings: Map<string, Reading[]>,
  nowMs: number,
): Finding[] {
  const findings: Finding[] = [];
  const week = isoWeek(new Date(nowMs));

  // ---- overdue ----
  const overdue = items
    .filter((i) => OPEN.includes(i.status) && i.due_date && Date.parse(i.due_date) < nowMs)
    .map((i) => ({ item: i, days: Math.floor((nowMs - Date.parse(i.due_date!)) / DAY) }))
    .filter((o) => o.days >= 1)
    .sort((x, y) => y.days - x.days);

  if (overdue.length > MAX_SEPARATE_OVERDUE) {
    const unowned = overdue.filter((o) => !o.item.assignee?.trim()).length;
    findings.push({
      kind: 'notice',
      title: `${overdue.length} action items are overdue`,
      description: overdue.slice(0, 10).map((o) => `• ${o.item.title} (${o.days} days, ${o.item.assignee?.trim() || 'no owner'})`).join('\n')
        + (overdue.length > 10 ? `\n…and ${overdue.length - 10} more.` : ''),
      rationale: `Oldest is ${overdue[0].days} days past its due date.${unowned ? ` ${unowned} have no owner.` : ''}`,
      priority: overdue[0].days > 14 ? 'high' : 'medium',
      dedupe_key: `overdue-summary:${week}`,
      subject_id: null,
      payload: { action_item_ids: overdue.map((o) => o.item.id) },
    });
  } else {
    for (const { item, days } of overdue) {
      const owner = item.assignee?.trim();
      findings.push({
        kind: 'notice',
        title: `Overdue ${days} day${days === 1 ? '' : 's'}: ${item.title}`.slice(0, 160),
        description: owner
          ? `Owner: ${owner}. Due ${item.due_date!.slice(0, 10)}, status ${item.status.replace('_', ' ')}.`
          : `No owner is assigned. Due ${item.due_date!.slice(0, 10)}, status ${item.status.replace('_', ' ')}.`,
        rationale: owner ? 'Check in with the owner or move the due date.' : 'Assign an owner so someone is accountable for it.',
        priority: days > 14 || item.priority === 'high' || item.priority === 'critical' ? 'high' : 'medium',
        dedupe_key: `overdue:${item.id}:${week}`,
        subject_id: item.id,
        payload: { action_item_id: item.id, days_overdue: days },
      });
    }
  }

  // ---- did the fix work? ----
  for (const item of items) {
    if (item.status !== 'completed') continue;
    const doneMs = Date.parse(item.completed_at ?? item.updated_at ?? '');
    if (!Number.isFinite(doneMs)) continue;
    const age = (nowMs - doneMs) / DAY;
    if (age < SETTLE_DAYS || age > Math.max(LOOKBACK_DAYS, WEEKLY_LOOKBACK_DAYS)) continue;
    const done = dateOnly(doneMs);
    const key = `effect:${item.id}:${done}`;

    const metric = item.related_metric_id ? metrics.get(item.related_metric_id) : undefined;
    if (!metric) {
      if (age > LOOKBACK_DAYS) continue;
      findings.push({
        kind: 'notice',
        title: `Can't check whether "${item.title}" worked`.slice(0, 160),
        description: 'This completed action item is not linked to a metric, so its effect can\'t be measured.',
        rationale: 'Link the metric it was meant to improve, and future fixes like it will be checked automatically.',
        priority: 'low',
        dedupe_key: `unlinked:${item.id}`,
        subject_id: item.id,
        payload: { action_item_id: item.id },
      });
      continue;
    }

    const series = readings.get(metric.id) ?? [];
    const cadence = cadenceOf(series);
    const w = WINDOWS[cadence];
    if (age < w.settle || age > w.lookback) continue;
    const r = measureEffect(metric, series, doneMs, nowMs, cadence);
    const unit = metric.unit ? ` ${metric.unit}` : '';
    const periods = cadence === 'week' ? 'weeks' : 'days';
    const numbers = r.before !== undefined
      ? `${metric.name} averaged ${fmt(r.before)}${unit} in the ${w.span} before ${done} and ${fmt(r.after!)}${unit} afterwards`
        + (r.changePct != null ? ` (${r.changePct > 0 ? '+' : ''}${r.changePct.toFixed(1)}%)` : '')
        + `, from ${r.beforeN} and ${r.afterN} ${periods} of data${cadence === 'week' ? ' (weekly averages)' : ''}. The difference is ${r.evidence}.`
      : '';
    const payload = { action_item_id: item.id, metric_id: metric.id, completed_on: done, ...r };

    if (r.verdict === 'not_enough_data') {
      if (age < w.waitForData) continue; // more data may still arrive
      findings.push({
        kind: 'notice',
        title: `Not enough data to tell if "${item.title}" worked`.slice(0, 160),
        description: `${metric.name} has ${r.beforeN} ${periods} of readings in the ${w.span} before ${done} and ${r.afterN} afterwards; at least ${MIN_PERIODS} of each are needed.`,
        rationale: 'Check that this metric is still receiving readings.',
        priority: 'low', dedupe_key: key, subject_id: item.id, payload,
      });
    } else if (r.verdict === 'improved') {
      findings.push({
        kind: 'notice',
        title: `It worked: "${item.title}"`.slice(0, 160),
        description: numbers,
        rationale: 'Consider adding this metric to a control plan so the gain holds.',
        priority: 'low', dedupe_key: key, subject_id: item.id, payload,
      });
    } else if (r.verdict === 'unknown_direction') {
      findings.push({
        kind: 'notice',
        title: `${metric.name} changed after "${item.title}"`.slice(0, 160),
        description: numbers,
        rationale: `SigmaSense can't tell whether higher or lower is better for ${metric.name}. Set a baseline and target on the metric so future checks can judge it.`,
        priority: 'low', dedupe_key: key, subject_id: item.id, payload,
      });
    } else {
      const worse = r.verdict === 'worse';
      findings.push({
        kind: 'reopen_action_item',
        title: `Reopen "${item.title}"`.slice(0, 160),
        description: numbers,
        rationale: worse
          ? `${metric.name} got worse after this was completed, so the fix may not have addressed the cause.`
          : `${metric.name} has not changed by a meaningful, statistically significant amount since this was completed, so the fix may not have worked.`,
        priority: worse ? 'high' : 'medium', dedupe_key: key, subject_id: item.id, payload,
      });
    }
  }

  return findings;
}
