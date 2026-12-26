import { describe, expect, it } from 'vitest';
import { cadenceOf, isoWeek, lowerIsBetter, measureEffect, reviewActionItems, type ActionItemRow, type MetricRow, type Reading } from './followThrough';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

const item = (over: Partial<ActionItemRow>): ActionItemRow => ({
  id: 'i1', title: 'Add triage nurse', status: 'open', priority: 'medium', due_date: null,
  completed_at: null, updated_at: null, related_metric_id: null, assignee: 'Sam', ...over,
});
const wait: MetricRow = { id: 'm1', name: 'ED Wait Time', unit: 'min', target_value: 30, baseline_value: null };

/** One reading a day from `fromDaysAgo` to `toDaysAgo` (exclusive), value from fn. */
function series(fromDaysAgo: number, toDaysAgo: number, fn: (i: number) => number): Reading[] {
  const out: Reading[] = [];
  for (let d = fromDaysAgo, i = 0; d > toDaysAgo; d--, i++) out.push({ value: fn(i), timestamp: ago(d) });
  return out;
}
const wobble = (base: number) => (i: number) => base + (i % 3) - 1;

describe('lowerIsBetter', () => {
  it('uses target vs baseline first, then the name', () => {
    expect(lowerIsBetter({ name: 'Satisfaction', target_value: 2, baseline_value: 5 })).toBe(true);
    expect(lowerIsBetter({ name: 'ED Wait Time', target_value: null, baseline_value: null })).toBe(true);
    expect(lowerIsBetter({ name: 'Patient Satisfaction', target_value: null, baseline_value: null })).toBe(false);
    expect(lowerIsBetter({ name: 'Widgets', target_value: null, baseline_value: null })).toBeNull();
  });
});

describe('isoWeek', () => {
  it('formats ISO weeks', () => {
    expect(isoWeek(new Date('2026-12-24T00:00:00Z'))).toBe('2026-W52');
    expect(isoWeek(new Date('2027-01-01T00:00:00Z'))).toBe('2026-W53');
  });
});

describe('overdue', () => {
  it('flags each overdue item once a week, noting a missing owner', () => {
    const f = reviewActionItems([
      item({ id: 'a', due_date: ago(20), assignee: null }),
      item({ id: 'b', due_date: ago(3) }),
      item({ id: 'c', due_date: ago(3), status: 'completed' }),
      item({ id: 'd', due_date: ago(-2) }),
    ], new Map(), new Map(), NOW);
    expect(f.map((x) => x.subject_id)).toEqual(['a', 'b']);
    expect(f[0].priority).toBe('high');
    expect(f[0].description).toContain('No owner');
    expect(f[0].dedupe_key).toBe('overdue:a:2026-W52');
  });

  it('summarises when more than five are overdue', () => {
    const items = Array.from({ length: 7 }, (_, i) => item({ id: `o${i}`, due_date: ago(i + 2) }));
    const f = reviewActionItems(items, new Map(), new Map(), NOW);
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('7 action items are overdue');
    expect((f[0].payload.action_item_ids as string[]).length).toBe(7);
  });
});

describe('did the fix work', () => {
  const metrics = new Map([[wait.id, wait]]);
  const done = item({ status: 'completed', completed_at: ago(45), related_metric_id: 'm1' });

  it('reports an improvement', () => {
    const r = new Map([['m1', [...series(73, 45, wobble(60)), ...series(38, 0, wobble(40))]]]);
    const f = reviewActionItems([done], metrics, r, NOW);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('notice');
    expect(f[0].title).toContain('It worked');
    expect(f[0].description).toContain('-33');
  });

  it('proposes reopening when the metric got worse', () => {
    const r = new Map([['m1', [...series(73, 45, wobble(40)), ...series(38, 0, wobble(60))]]]);
    const f = reviewActionItems([done], metrics, r, NOW);
    expect(f[0].kind).toBe('reopen_action_item');
    expect(f[0].priority).toBe('high');
    expect(f[0].payload.action_item_id).toBe('i1');
  });

  it('proposes reopening when nothing changed', () => {
    const r = new Map([['m1', [...series(73, 45, wobble(50)), ...series(38, 0, wobble(50))]]]);
    const f = reviewActionItems([done], metrics, r, NOW);
    expect(f[0].kind).toBe('reopen_action_item');
    expect(f[0].priority).toBe('medium');
  });

  it('waits until the fix has settled and while data may still arrive', () => {
    expect(reviewActionItems([{ ...done, completed_at: ago(10) }], metrics, new Map(), NOW)).toEqual([]);
    expect(reviewActionItems([done], metrics, new Map(), NOW)).toEqual([]);
    const late = reviewActionItems([{ ...done, completed_at: ago(70) }], metrics, new Map(), NOW);
    expect(late[0].title).toContain('Not enough data');
  });

  it('asks for a metric link when there is none', () => {
    const f = reviewActionItems([{ ...done, related_metric_id: null }], metrics, new Map(), NOW);
    expect(f[0].dedupe_key).toBe('unlinked:i1');
  });

  it('keys each completion separately so a re-completed item is checked again', () => {
    const r = new Map([['m1', [...series(73, 45, wobble(60)), ...series(38, 0, wobble(40))]]]);
    const f = reviewActionItems([done], metrics, r, NOW);
    expect(f[0].dedupe_key).toBe(`effect:i1:${ago(45).slice(0, 10)}`);
  });
});

describe('measureEffect', () => {
  it('needs five days of data on each side', () => {
    const r = measureEffect(wait, series(30, 26, wobble(50)), NOW - 25 * DAY, NOW);
    expect(r.verdict).toBe('not_enough_data');
  });
  it('does not call a noisy dip an improvement', () => {
    // Six noisy days each side, 3.5 lower after: effect size ≈ 0.6, which the old
    // rule (d ≥ 0.5) called a win. With so few days it is not significant.
    const noisy = (base: number) => (i: number) => base + [8, -6, 3, -8, 5, -2, 7, -4][i % 8];
    const r = measureEffect(wait, [...series(31, 25, noisy(50)), ...series(18, 12, noisy(46.5))], NOW - 25 * DAY, NOW);
    expect(r.verdict).toBe('no_change');
    expect(Math.abs(r.effectSize!)).toBeGreaterThan(0.5); // what the old rule would have counted
    expect(r.pValue!).toBeGreaterThan(0.05);
    expect(r.evidence).toContain('Welch t-test');
  });
  it('calls a clear, sustained drop an improvement, with the evidence', () => {
    const r = measureEffect(wait, [...series(53, 25, wobble(50)), ...series(18, 0, wobble(40))], NOW - 25 * DAY, NOW);
    expect(r.verdict).toBe('improved');
    expect(r.pValue!).toBeLessThan(0.001);
    expect(r.evidence).toMatch(/^very unlikely to be chance/);
  });
});

/** One reading a week, like CDC data, from `fromDaysAgo` to `toDaysAgo` (inclusive). */
function weekly(fromDaysAgo: number, toDaysAgo: number, fn: (i: number) => number): Reading[] {
  const out: Reading[] = [];
  for (let d = fromDaysAgo, i = 0; d >= toDaysAgo; d -= 7, i++) out.push({ value: fn(i), timestamp: ago(d) });
  return out;
}

describe('weekly feeds', () => {
  const metrics = new Map([[wait.id, wait]]);
  // Completed 70 days ago; data arrives weekly and about two weeks late.
  const done = item({ status: 'completed', completed_at: ago(70), related_metric_id: 'm1' });
  const improved = [...weekly(154, 71, wobble(60)), ...weekly(63, 14, wobble(48))];

  it('tells weekly feeds from daily ones', () => {
    expect(cadenceOf(improved)).toBe('week');
    expect(cadenceOf(series(30, 0, wobble(50)))).toBe('day');
    expect(cadenceOf(weekly(14, 7, wobble(50)))).toBe('day'); // too few readings to tell
  });

  it('judges a weekly metric on weekly averages over 12 weeks', () => {
    const f = reviewActionItems([done], metrics, new Map([['m1', improved]]), NOW);
    expect(f).toHaveLength(1);
    expect(f[0].title).toContain('It worked');
    expect(f[0].description).toMatch(/in the 12 weeks before .* from 12 and 8 weeks of data \(weekly averages\)/);
    expect(f[0].payload.cadence).toBe('week');
  });

  it('would have had too little data with daily windows', () => {
    const daily = measureEffect(wait, improved, Date.parse(ago(70)), NOW, 'day');
    expect(daily.verdict).toBe('not_enough_data');
    expect(measureEffect(wait, improved, Date.parse(ago(70)), NOW).verdict).toBe('improved');
  });

  it('waits longer before judging, and before saying data is missing', () => {
    const recent = item({ status: 'completed', completed_at: ago(45), related_metric_id: 'm1' });
    const early = [...weekly(129, 46, wobble(60)), ...weekly(38, 14, wobble(48))];
    expect(reviewActionItems([recent], metrics, new Map([['m1', early]]), NOW)).toEqual([]);
    // Data stopped after the fix: wait (not "not enough data") until 120 days.
    const stopped = weekly(154, 71, wobble(60));
    expect(reviewActionItems([done], metrics, new Map([['m1', stopped]]), NOW)).toEqual([]);
    const old = item({ status: 'completed', completed_at: ago(130), related_metric_id: 'm1' });
    const f = reviewActionItems([old], metrics, new Map([['m1', weekly(214, 131, wobble(60))]]), NOW);
    expect(f[0].title).toContain('Not enough data');
    expect(f[0].description).toMatch(/12 weeks of readings in the 12 weeks before .* 0 afterwards/);
  });
});
