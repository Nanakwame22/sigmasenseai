// Follow-through agent: closes the loop on improvement work.
//
//   - Overdue action items: one notice per item per week (or one summary
//     when more than five are overdue), naming the owner, or saying there is
//     none.
//   - Completed action items linked to a metric: three weeks after the fix,
//     compares the metric's daily averages for the 4 weeks before completion
//     with weeks 2-6 after it. If it improved, says so; if it did not, or got
//     worse, proposes reopening the item. Items with no linked metric get one
//     notice asking for one.
//
// Pure: takes rows, returns findings. The run-agents function reads the rows
// and stores the findings as inbox items. No AI model is involved.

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
  kind: 'notice' | 'reopen_action_item' | 'dismiss_alerts' | 'set_cpi_mapping' | 'advance_project_phase' | 'create_action_item';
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
const BEFORE_DAYS = 28;
const AFTER_START_DAYS = 7;
const AFTER_END_DAYS = 42;
const MIN_DAYS_OF_DATA = 5;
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

function dailyMeans(readings: Reading[], from: number, to: number): number[] {
  const byDay = new Map<string, { sum: number; n: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp);
    const v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v) || t < from || t >= to) continue;
    const k = r.timestamp.slice(0, 10);
    const e = byDay.get(k) ?? { sum: 0, n: 0 };
    e.sum += v; e.n++;
    byDay.set(k, e);
  }
  return [...byDay.values()].map((e) => e.sum / e.n);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs: number[]) => {
  const m = mean(xs);
  return xs.length > 1 ? xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1) : 0;
};
const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface EffectResult {
  verdict: 'improved' | 'worse' | 'no_change' | 'unknown_direction' | 'not_enough_data';
  before?: number;
  after?: number;
  changePct?: number | null;
  effectSize?: number;
  beforeDays: number;
  afterDays: number;
}

/** Compare the metric before and after the item was completed. */
export function measureEffect(metric: MetricRow, readings: Reading[], completedMs: number, nowMs: number): EffectResult {
  const before = dailyMeans(readings, completedMs - BEFORE_DAYS * DAY, completedMs);
  const after = dailyMeans(readings, completedMs + AFTER_START_DAYS * DAY, Math.min(completedMs + AFTER_END_DAYS * DAY, nowMs));
  if (before.length < MIN_DAYS_OF_DATA || after.length < MIN_DAYS_OF_DATA) {
    return { verdict: 'not_enough_data', beforeDays: before.length, afterDays: after.length };
  }
  const b = mean(before), a = mean(after);
  const pooled = Math.sqrt((variance(before) + variance(after)) / 2);
  const effectSize = pooled > 0 ? (a - b) / pooled : a === b ? 0 : Math.sign(a - b) * Infinity;
  const changePct = b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null;
  const base = { before: b, after: a, changePct, effectSize, beforeDays: before.length, afterDays: after.length };
  const meaningful = Math.abs(effectSize) >= 0.5 && (changePct === null || Math.abs(changePct) >= 3);
  if (!meaningful) return { verdict: 'no_change', ...base };
  const lower = lowerIsBetter(metric);
  if (lower === null) return { verdict: 'unknown_direction', ...base };
  return { verdict: (a < b) === lower ? 'improved' : 'worse', ...base };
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
    if (age < SETTLE_DAYS || age > LOOKBACK_DAYS) continue;
    const done = dateOnly(doneMs);
    const key = `effect:${item.id}:${done}`;

    const metric = item.related_metric_id ? metrics.get(item.related_metric_id) : undefined;
    if (!metric) {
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

    const r = measureEffect(metric, readings.get(metric.id) ?? [], doneMs, nowMs);
    const unit = metric.unit ? ` ${metric.unit}` : '';
    const numbers = r.before !== undefined
      ? `${metric.name} averaged ${fmt(r.before)}${unit} in the 4 weeks before ${done} and ${fmt(r.after!)}${unit} afterwards`
        + (r.changePct != null ? ` (${r.changePct > 0 ? '+' : ''}${r.changePct.toFixed(1)}%)` : '')
        + `, from ${r.beforeDays} and ${r.afterDays} days of data.`
      : '';
    const payload = { action_item_id: item.id, metric_id: metric.id, completed_on: done, ...r };

    if (r.verdict === 'not_enough_data') {
      if (age < 60) continue; // more data may still arrive
      findings.push({
        kind: 'notice',
        title: `Not enough data to tell if "${item.title}" worked`.slice(0, 160),
        description: `${metric.name} has ${r.beforeDays} days of readings in the 4 weeks before ${done} and ${r.afterDays} afterwards; at least ${MIN_DAYS_OF_DATA} of each are needed.`,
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
          : `${metric.name} has not changed meaningfully since this was completed, so the fix may not have worked.`,
        priority: worse ? 'high' : 'medium', dedupe_key: key, subject_id: item.id, payload,
      });
    }
  }

  return findings;
}
