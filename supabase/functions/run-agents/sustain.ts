// Sustain agent: keeps the gains from improvement projects.
//
//   1. Control plan: when a project reaches Control or is completed and its
//      metric has no control plan, proposes one: control limits from the
//      metric's latest readings (I-MR), how often to measure (from how often
//      data arrives), a starter reaction plan, and six months of watching.
//   2. Holding the gain: for each plan item tied to a project, compares the
//      last four weeks (daily averages; for weekly feeds, the last 12 weeks of
//      weekly readings) with the level the project achieved.
//      If the metric has slipped back significantly (one-sample t-test,
//      p < 0.05) and by a meaningful amount (half the gain lost, or a full
//      standard deviation), proposes reopening the project. When the
//      watching period ends with the gain intact, says so.
//   3. Gaps: plan items with no owner or no reaction plan.
//
// Pure: takes rows, returns findings. No AI model is involved.
import { imrLimits, mean, sampleSD, tTestPValue } from '../_shared/stats.ts';
import { readProject, type ProjectRow } from './copilot.ts';
import { cadenceOf, lowerIsBetter, periodMeans, type Cadence, type Finding } from './followThrough.ts';
import { hashKey, typicalGap } from './steward.ts';

export interface SustainMetric {
  id: string;
  name: string;
  unit: string | null;
  target_value: number | null;
  baseline_value: number | null;
  /** Readings from roughly the last six months, any order. */
  readings: Array<{ value: number; timestamp: string }>;
}

export interface PlanItem {
  id: string;
  project_id: string | null;
  metric_id: string | null;
  variable: string;
  owner: string | null;
  reaction_plan: string | null;
  lower_limit: number | null;
  upper_limit: number | null;
  locked_center: number | null;
  locked_sigma: number | null;
  before_value: number | null;
  monitor_until: string | null;
  created_at: string;
}

const HOUR = 3_600_000;
const DAY = 86_400_000;
export const MONITOR_DAYS = 180;
/** Readings used to set control limits. */
const LIMIT_POINTS = 60;
const MIN_LIMIT_POINTS = 10;
const CHECK_DAYS: Record<Cadence, number> = { day: 28, week: 84 };
const CHECK_SPAN: Record<Cadence, string> = { day: 'four weeks', week: '12 weeks' };
const MIN_CHECK_PERIODS = 5;
const SLIP_SHARE = 0.5;

const fmtNum = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3))));
const withUnit = (v: number, unit: string | null) => {
  const u = (unit ?? '').trim();
  return u === '%' ? `${fmtNum(v)}%` : u && u !== 'probability' ? `${fmtNum(v)} ${u}` : fmtNum(v);
};
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const month = (ms: number) => new Date(ms).toISOString().slice(0, 7);

export function frequencyLabel(gapMs: number | null): string {
  if (gapMs === null) return 'Weekly';
  if (gapMs <= 2 * HOUR) return 'Hourly';
  if (gapMs <= 36 * HOUR) return 'Daily';
  if (gapMs <= 10 * DAY) return 'Weekly';
  return 'Monthly';
}

function sortedReadings(m: SustainMetric) {
  return m.readings
    .map((r) => ({ t: Date.parse(r.timestamp), v: Number(r.value) }))
    .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.v))
    .sort((a, b) => a.t - b.t);
}

/** Control limits and the rest of a proposed plan item, from the metric's latest readings. */
export function proposePlan(metric: SustainMetric, completedMs: number | null, nowMs: number) {
  const rs = sortedReadings(metric);
  // Prefer readings after the project finished: that is the level to hold.
  const after = completedMs !== null ? rs.filter((r) => r.t >= completedMs) : [];
  const afterCompletion = after.length >= MIN_LIMIT_POINTS;
  const basis = (afterCompletion ? after : rs).slice(-LIMIT_POINTS);
  if (basis.length < MIN_LIMIT_POINTS) return null;
  const values = basis.map((r) => r.v);
  const lim = imrLimits(values);
  if (!(lim.sigmaWithin > 0)) return null;
  const nonNegative = values.every((v) => v >= 0);
  const lower = nonNegative ? Math.max(0, lim.lcl) : lim.lcl;
  const round = (v: number) => Number(v.toPrecision(4));
  return {
    center: round(lim.center),
    sigma: round(lim.sigmaWithin),
    lower_limit: round(lower),
    upper_limit: round(lim.ucl),
    frequency: frequencyLabel(typicalGap(metric.readings)),
    points: basis.length,
    from: basis[0].t,
    to: basis[basis.length - 1].t,
    monitor_until: new Date(nowMs + MONITOR_DAYS * DAY).toISOString(),
    afterCompletion,
  };
}

export interface SlipResult {
  verdict: 'slipped' | 'holding' | 'not_enough_data' | 'unknown_direction';
  recent?: number;
  pValue?: number;
  lostShare?: number | null;
  /** Days (or weeks, for weekly feeds) with readings in the window. */
  periods: number;
  cadence: Cadence;
}

/** Is the metric still at the level the project achieved? */
export function checkSlip(metric: SustainMetric, item: PlanItem, nowMs: number): SlipResult {
  const cadence = cadenceOf(metric.readings);
  const recent = periodMeans(metric.readings, nowMs - CHECK_DAYS[cadence] * DAY, nowMs + 1, cadence);
  const periods = recent.length;
  if (periods < MIN_CHECK_PERIODS || item.locked_center === null) return { verdict: 'not_enough_data', periods, cadence };
  const c = Number(item.locked_center);
  const before = item.before_value === null ? null : Number(item.before_value);
  let lower = lowerIsBetter(metric);
  if (lower === null && before !== null && before !== c) lower = before > c;
  const m = mean(recent);
  if (lower === null) return { verdict: 'unknown_direction', recent: m, periods, cadence };
  const sd = sampleSD(recent);
  const t = sd > 0 ? (m - c) / (sd / Math.sqrt(recent.length)) : m === c ? 0 : Math.sign(m - c) * Infinity;
  const pValue = tTestPValue(t, recent.length - 1);
  const worse = lower ? m > c : m < c;
  const lostShare = before !== null && before !== c ? (m - c) / (before - c) : null;
  const sigma = item.locked_sigma === null ? 0 : Number(item.locked_sigma);
  const big = (lostShare !== null && lostShare >= SLIP_SHARE) || (sigma > 0 && Math.abs(m - c) >= sigma);
  return { verdict: worse && pValue < 0.05 && big ? 'slipped' : 'holding', recent: m, pValue, lostShare, periods, cadence };
}

export function sustainReview(projects: ProjectRow[], metrics: SustainMetric[], plan: PlanItem[], nowMs: number): Finding[] {
  const findings: Finding[] = [];
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const byName = new Map(metrics.map((m) => [m.name.trim().toLowerCase(), m]));
  const projectById = new Map(projects.map((p) => [p.id, p]));

  // 1. Projects at Control or done, whose metric has no control plan.
  for (const p of projects) {
    const inControl = p.status === 'completed' || p.phase === 'control';
    if (!inControl) continue;
    const c = readProject(p);
    const metric = (c.metricId && byId.get(c.metricId)) || (c.metricName && byName.get(c.metricName.toLowerCase())) || null;
    if (!metric) continue; // the co-pilot already asks for a metric
    if (plan.some((i) => i.project_id === p.id || i.metric_id === metric.id)) continue;
    const completedMs = p.completion_date ? Date.parse(p.completion_date) : null;
    const proposal = proposePlan(metric, Number.isFinite(completedMs ?? NaN) ? completedMs : null, nowMs);
    if (!proposal) {
      findings.push({
        kind: 'notice',
        title: `Not enough data for a control plan for "${p.name}"`.slice(0, 160),
        description: `${metric.name} needs at least ${MIN_LIMIT_POINTS} readings to set control limits; it has ${metric.readings.length} in the last six months, or they don't vary. Import or connect its data, then the sustain agent will propose a plan.`,
        rationale: 'Without a control plan nobody is watching whether the gain holds.',
        priority: 'low', dedupe_key: `sustain-plan-data:${p.id}`, subject_id: p.id, subject_table: 'dmaic_projects',
        payload: { project_id: p.id, metric_id: metric.id },
      });
      continue;
    }
    const before = c.baseline ?? (metric.baseline_value === null ? null : Number(metric.baseline_value));
    const range = `${withUnit(proposal.lower_limit, metric.unit)} to ${withUnit(proposal.upper_limit, metric.unit)}`;
    const reaction = `If ${metric.name} goes outside ${range}: 1) check the reading is correct; 2) find what changed (staffing, volume, process, systems); 3) contain it and fix the cause; 4) tell the project owner. If it happens again within a month, reopen the project.`;
    findings.push({
      kind: 'create_control_plan',
      title: `Set up a control plan for "${p.name}"`.slice(0, 160),
      description:
        `"${p.name}" is ${p.status === 'completed' ? 'completed' : 'in Control'}, but nothing is watching ${metric.name} to make sure the gain holds.\n\n` +
        `Proposed plan:\n• Control limits: ${range}, around ${withUnit(proposal.center, metric.unit)} (from ${proposal.points} readings, ${fmtDate(proposal.from)} to ${fmtDate(proposal.to)}${proposal.afterCompletion ? ', after the project finished' : ''})\n` +
        `• Measure: ${proposal.frequency.toLowerCase()}\n• Reaction plan: ${reaction}\n` +
        `• The sustain agent checks every month for six months that ${metric.name} is still at the improved level, and proposes reopening the project if it slips.\n\n` +
        `Add an owner after approving, on the Control page.`,
      rationale: 'Most improvement gains fade within months unless someone is watching the metric.',
      priority: 'medium',
      dedupe_key: `sustain-plan:${p.id}:${metric.id}`,
      subject_id: p.id,
      subject_table: 'dmaic_projects',
      payload: {
        project_id: p.id, metric_id: metric.id, variable: metric.name,
        lower_limit: proposal.lower_limit, upper_limit: proposal.upper_limit,
        locked_center: proposal.center, locked_sigma: proposal.sigma, before_value: before,
        measurement_frequency: proposal.frequency, reaction_plan: reaction, monitor_until: proposal.monitor_until,
      },
    });
  }

  // 2. Is each project's gain holding?
  for (const item of plan) {
    if (!item.project_id || item.locked_center === null || !item.metric_id) continue;
    const metric = byId.get(item.metric_id);
    if (!metric) continue;
    const p = projectById.get(item.project_id);
    const projectName = p?.name ?? item.variable;
    const until = item.monitor_until ? Date.parse(item.monitor_until) : null;
    const watching = until === null || nowMs < until;
    const r = checkSlip(metric, item, nowMs);
    const unitWord = (n: number) => `${n} ${r.cadence}${n === 1 ? '' : 's'}`;

    if (r.verdict === 'not_enough_data') {
      if (!watching) continue;
      findings.push({
        kind: 'notice',
        title: `Can't confirm "${projectName}" is holding its gain`.slice(0, 160),
        description: `${metric.name} has ${unitWord(r.periods)} of readings in the last ${CHECK_SPAN[r.cadence]}; at least ${MIN_CHECK_PERIODS} are needed to check it against the improved level of ${withUnit(Number(item.locked_center), metric.unit)}.`,
        rationale: 'A control plan only works while its metric keeps reporting.',
        priority: 'low', dedupe_key: `sustain-stale:${item.id}:${month(nowMs)}`, subject_id: item.project_id, subject_table: 'dmaic_projects',
        payload: { project_id: item.project_id, plan_item_id: item.id, metric_id: metric.id },
      });
      continue;
    }
    if (r.verdict === 'slipped') {
      const reopenable = p && (p.status === 'completed' || p.phase === 'control');
      const lost = r.lostShare != null ? ` That is about ${Math.round(Math.min(r.lostShare, 9.99) * 100)}% of the improvement lost.` : '';
      const description =
        `${metric.name} has averaged ${withUnit(r.recent!, metric.unit)} over the last ${unitWord(r.periods)} with data, against the improved level of ${withUnit(Number(item.locked_center), metric.unit)}` +
        (item.before_value !== null ? ` (it was ${withUnit(Number(item.before_value), metric.unit)} before the project)` : '') +
        `.${lost} The slip is unlikely to be chance (p = ${r.pValue! < 0.001 ? '< 0.001' : r.pValue!.toFixed(3)}, one-sample t-test on ${r.cadence === 'week' ? 'weekly readings' : 'daily averages'}).`;
      findings.push({
        kind: reopenable ? 'reopen_project' : 'notice',
        title: reopenable ? `Reopen "${projectName}": the gain is slipping`.slice(0, 160) : `"${projectName}" is losing its gain`.slice(0, 160),
        description: description + (reopenable ? '\n\nApproving moves the project back to Improve so the team can find what changed.' : ''),
        rationale: 'Catching a slip early is far cheaper than redoing the project later.',
        priority: 'high',
        dedupe_key: `sustain-slip:${item.id}:${month(nowMs)}`,
        subject_id: item.project_id,
        subject_table: 'dmaic_projects',
        payload: { project_id: item.project_id, plan_item_id: item.id, metric_id: metric.id, to_phase: 'improve', recent: r.recent, locked_center: item.locked_center, before_value: item.before_value, p_value: r.pValue },
      });
      continue;
    }
    if (r.verdict === 'holding' && !watching) {
      findings.push({
        kind: 'notice',
        title: `"${projectName}" held its gain`.slice(0, 160),
        description: `${metric.name} is still at the improved level (${withUnit(r.recent!, metric.unit)} over the last ${unitWord(r.periods)} with data, against ${withUnit(Number(item.locked_center), metric.unit)}) after the six-month watch. The control plan's limits keep alerting if it drifts.`,
        rationale: 'Worth recognising the team, and you can reduce how often it is audited.',
        priority: 'low', dedupe_key: `sustain-held:${item.id}`, subject_id: item.project_id, subject_table: 'dmaic_projects',
        payload: { project_id: item.project_id, plan_item_id: item.id, metric_id: metric.id, recent: r.recent },
      });
    }
  }

  // 3. Plan items nobody owns, or with no reaction plan.
  const gaps = plan.filter((i) => !i.owner?.trim() || !i.reaction_plan?.trim());
  if (gaps.length) {
    const lines = gaps.slice(0, 15).map((i) => `• ${i.variable}: ${[!i.owner?.trim() && 'no owner', !i.reaction_plan?.trim() && 'no reaction plan'].filter(Boolean).join(', ')}`);
    findings.push({
      kind: 'notice',
      title: `${gaps.length} control plan item${gaps.length === 1 ? ' needs' : 's need'} an owner or reaction plan`,
      description: `${lines.join('\n')}${gaps.length > 15 ? `\n…and ${gaps.length - 15} more` : ''}\n\nAdd them on the Control page, so an alert reaches someone who knows what to do.`,
      rationale: 'A limit with no owner or reaction plan gets noticed but not acted on.',
      priority: 'low',
      dedupe_key: `sustain-gaps:${hashKey(gaps.map((g) => `${g.id}:${!g.owner?.trim()}:${!g.reaction_plan?.trim()}`).sort())}`,
      subject_id: null,
      subject_table: 'control_plan_items',
      payload: { plan_item_ids: gaps.map((g) => g.id) },
    });
  }
  return findings;
}
