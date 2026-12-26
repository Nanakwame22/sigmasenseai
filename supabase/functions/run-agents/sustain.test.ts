import { describe, expect, it } from 'vitest';
import type { ProjectRow } from './copilot';
import { checkSlip, frequencyLabel, proposePlan, sustainReview, type PlanItem, type SustainMetric } from './sustain';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const wob = (i: number) => [0.4, -0.3, 0.1, -0.5, 0.3, -0.1, 0.5, -0.4][i % 8];

/** One reading a day for `days` days ending `endDaysAgo` ago. */
const daily = (days: number, level: number, endDaysAgo = 0) =>
  Array.from({ length: days }, (_, i) => ({ value: level + wob(i), timestamp: iso(endDaysAgo + days - 1 - i) }));

const project = (over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: 'p1', name: 'No-shows', phase: 'control', status: 'active', created_at: iso(300), completion_date: null, expected_savings: null,
  project_data: { measure: { msaResults: { kpi: { id: 'm1', name: 'No-Show Rate (%)' } } }, analyze: { problemContext: { baseline: '12', target: '9' } } },
  define_data: null, measure_data: null, analyze_data: null, improve_data: null, control_data: null, closure_data: null,
  ...over,
});
const metric = (over: Partial<SustainMetric> = {}): SustainMetric => ({
  id: 'm1', name: 'No-Show Rate (%)', unit: '%', target_value: 9, baseline_value: 12, readings: daily(40, 9), ...over,
});
const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  id: 'c1', project_id: 'p1', metric_id: 'm1', variable: 'No-Show Rate (%)', owner: 'Ama', reaction_plan: 'Call the clinic lead',
  lower_limit: 7.5, upper_limit: 10.5, locked_center: 9, locked_sigma: 0.5, before_value: 12, monitor_until: iso(-100), created_at: iso(80),
  ...over,
});

describe('proposing a control plan', () => {
  it('proposes limits, frequency and a reaction plan when a project reaches Control', () => {
    const f = sustainReview([project()], [metric()], [], NOW);
    expect(f).toHaveLength(1);
    const p = f[0];
    expect(p.kind).toBe('create_control_plan');
    expect(p.dedupe_key).toBe('sustain-plan:p1:m1');
    expect(p.payload).toMatchObject({ project_id: 'p1', metric_id: 'm1', measurement_frequency: 'Daily', before_value: 12 });
    const pl = p.payload as { locked_center: number; lower_limit: number; upper_limit: number };
    expect(pl.locked_center).toBeCloseTo(9, 0);
    expect(pl.lower_limit).toBeLessThan(pl.locked_center);
    expect(pl.upper_limit).toBeGreaterThan(pl.locked_center);
    expect(p.description).toContain('Reaction plan: If No-Show Rate (%) goes outside');
  });
  it('uses readings after the project finished when there are enough', () => {
    const readings = [...daily(30, 12, 30), ...daily(30, 9)];
    const plan = proposePlan(metric({ readings }), NOW - 30 * DAY, NOW)!;
    expect(plan.center).toBeCloseTo(9, 0);
    expect(plan.afterCompletion).toBe(true);
  });
  it('skips projects that already have a plan, active projects, and asks for data when there is too little', () => {
    expect(sustainReview([project()], [metric()], [item({ project_id: null })], NOW)).toHaveLength(0); // its metric is already covered
    expect(sustainReview([project({ phase: 'improve' })], [metric()], [], NOW)).toHaveLength(0);
    const f = sustainReview([project({ status: 'completed', phase: 'analyze' })], [metric({ readings: daily(4, 9) })], [], NOW);
    expect(f[0].dedupe_key).toBe('sustain-plan-data:p1');
  });
  it('never sets a negative lower limit for a metric that cannot go below zero', () => {
    const plan = proposePlan(metric({ readings: daily(30, 0.6) }), null, NOW)!; // readings 0.1–1.1
    expect(plan.lower_limit).toBeGreaterThanOrEqual(0);
  });
  it('labels measurement frequency from how often data arrives', () => {
    expect(frequencyLabel(3_600_000)).toBe('Hourly');
    expect(frequencyLabel(DAY)).toBe('Daily');
    expect(frequencyLabel(7 * DAY)).toBe('Weekly');
    expect(frequencyLabel(null)).toBe('Weekly');
  });
});

describe('holding the gain', () => {
  it('holds when the metric stays at the improved level', () => {
    expect(checkSlip(metric(), item(), NOW).verdict).toBe('holding');
    expect(sustainReview([project()], [metric()], [item()], NOW)).toHaveLength(0);
  });
  it('proposes reopening when the gain slips back significantly', () => {
    const slipping = metric({ readings: [...daily(30, 9, 28), ...daily(28, 10.8)] }); // 60% of the gain lost
    const r = checkSlip(slipping, item(), NOW);
    expect(r.verdict).toBe('slipped');
    expect(r.lostShare!).toBeCloseTo(0.6, 1);
    const f = sustainReview([project({ status: 'completed' })], [slipping], [item()], NOW);
    expect(f[0].kind).toBe('reopen_project');
    expect(f[0].priority).toBe('high');
    expect(f[0].description).toMatch(/about \d+% of the improvement lost/);
    expect(f[0].dedupe_key).toBe('sustain-slip:c1:2026-12');
  });
  it('does not call a small wobble a slip', () => {
    const wobbly = metric({ readings: daily(28, 9.2) });
    expect(checkSlip(wobbly, item(), NOW).verdict).toBe('holding');
  });
  it('only warns (does not reopen) when the project is already open again', () => {
    const slipping = metric({ readings: daily(28, 11) });
    const f = sustainReview([project({ phase: 'improve' })], [slipping], [item()], NOW);
    expect(f[0].kind).toBe('notice');
    expect(f[0].title).toContain('is losing its gain');
  });
  it('says so when the watch ends with the gain intact, and asks for data when the feed stops', () => {
    const done = sustainReview([project()], [metric()], [item({ monitor_until: iso(1) })], NOW);
    expect(done[0].dedupe_key).toBe('sustain-held:c1');
    const stale = sustainReview([project()], [metric({ readings: daily(10, 9, 40) })], [item()], NOW);
    expect(stale[0].dedupe_key).toBe('sustain-stale:c1:2026-12');
  });
});

describe('plan gaps', () => {
  it('lists items with no owner or reaction plan, once until they change', () => {
    const f = sustainReview([], [], [item({ project_id: null, owner: null }), item({ id: 'c2', project_id: null, reaction_plan: ' ' })], NOW);
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('2 control plan items need an owner or reaction plan');
    expect(f[0].description).toContain('no owner');
    expect(f[0].description).toContain('no reaction plan');
    const again = sustainReview([], [], [item({ project_id: null, owner: null }), item({ id: 'c2', project_id: null, reaction_plan: ' ' })], NOW);
    expect(again[0].dedupe_key).toBe(f[0].dedupe_key);
  });
});

/** One reading a week (like CDC data) for `weeks` weeks, the last `endDaysAgo` ago. */
const weeklyReadings = (weeks: number, level: number, endDaysAgo = 14) =>
  Array.from({ length: weeks }, (_, i) => ({ value: level + wob(i), timestamp: iso(endDaysAgo + (weeks - 1 - i) * 7) }));

describe('weekly feeds', () => {
  it('checks the gain on weekly readings from the last 12 weeks, despite the reporting lag', () => {
    const r = checkSlip(metric({ readings: weeklyReadings(26, 9) }), item(), NOW);
    expect(r.cadence).toBe('week');
    expect(r.periods).toBe(11);
    expect(r.verdict).toBe('holding');
    expect(sustainReview([project()], [metric({ readings: weeklyReadings(26, 9) })], [item()], NOW)).toHaveLength(0);
  });
  it('spots a weekly metric slipping, in weeks', () => {
    const slipping = metric({ readings: [...weeklyReadings(14, 9, 98), ...weeklyReadings(12, 10.8)] });
    const f = sustainReview([project({ status: 'completed' })], [slipping], [item()], NOW);
    expect(f[0].kind).toBe('reopen_project');
    expect(f[0].description).toMatch(/over the last 11 weeks with data/);
    expect(f[0].description).toContain('t-test on weekly readings');
  });
  it('asks for data in weeks when a weekly feed stops', () => {
    const stale = sustainReview([project()], [metric({ readings: weeklyReadings(10, 9, 70) })], [item()], NOW);
    expect(stale[0].dedupe_key).toBe('sustain-stale:c1:2026-12');
    expect(stale[0].description).toMatch(/has 3 weeks of readings in the last 12 weeks/);
  });
});
