import { describe, expect, it } from 'vitest';
import { buckets, earlyWarnings, fitLine, type WarningMetric } from './earlyWarning';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');

/** One reading per step, oldest first, the newest at NOW - lastAgo. */
const series = (n: number, step: number, fn: (i: number) => number, lastAgo = HOUR) =>
  Array.from({ length: n }, (_, i) => ({ value: fn(i), timestamp: new Date(NOW - lastAgo - (n - 1 - i) * step).toISOString() }));
// Deterministic wobble so data isn't perfectly smooth.
const noise = (i: number, size: number) => (((i * 7919) % 13) / 13 - 0.5) * size;

const metric = (over: Partial<WarningMetric>): WarningMetric => ({
  id: 'm1', name: 'ED Wait Time', unit: 'min', target_value: 30, baseline_value: 40,
  upper_threshold: 45, lower_threshold: null, readings: series(30, DAY, (i) => 30 + noise(i, 2)), ...over,
});
const run = (ms: WarningMetric[]) => earlyWarnings(ms, NOW);

describe('trend toward a limit', () => {
  it('warns when a steady daily rise will cross the upper limit soon, and proposes an action item', () => {
    // 30 → ~43 over 14 days, +1/day: crosses 45 in about 2 days.
    const f = run([metric({ readings: series(30, DAY, (i) => (i < 16 ? 30 : 30 + (i - 16) * 1.0) + noise(i, 0.6)) })]);
    const notice = f.find((x) => x.kind === 'notice')!;
    expect(notice.title).toMatch(/ED Wait Time is on course to cross its upper limit in about \d days?/);
    expect(notice.description).toContain('upper limit of 45 min');
    expect(notice.priority).toBe('high');
    const action = f.find((x) => x.kind === 'create_action_item')!;
    expect(action.payload).toMatchObject({ metric_id: 'm1' });
    expect(action.dedupe_key).toMatch(/^early-action:m1:upper:/);
  });

  it('warns without an action item when the crossing is further off', () => {
    const f = run([metric({ upper_threshold: 60, readings: series(30, DAY, (i) => 30 + i * 0.8 + noise(i, 0.6)) })]);
    expect(f.map((x) => x.kind)).toEqual(['notice']);
    expect(f[0].priority).toBe('medium');
  });

  it('works on hourly data and falling metrics with a lower limit', () => {
    const f = run([metric({ name: 'Available Beds', unit: 'beds', target_value: 10, baseline_value: 5, upper_threshold: null, lower_threshold: 2,
      readings: series(72, HOUR, (i) => (i < 30 ? 14 : 14 - (i - 30) * 0.2) + noise(i, 0.3)) })]);
    expect(f[0].title).toMatch(/Available Beds is on course to cross its lower limit in about \d+ hours/);
  });

  it('ignores noise, flat data and metrics already past the limit', () => {
    expect(run([metric({ readings: series(30, DAY, (i) => 35 + noise(i, 12)) })])).toEqual([]);
    expect(run([metric({})])).toEqual([]);
    expect(run([metric({ readings: series(30, DAY, (i) => 40 + i * 0.5) })])).toEqual([]); // already above 45
  });

  it('ignores stopped feeds', () => {
    const f = run([metric({ readings: series(30, DAY, (i) => 30 + i * 0.8, 40 * DAY) })]);
    expect(f).toEqual([]);
  });
});

describe('sustained shift', () => {
  it('flags a run on the bad side of the usual level', () => {
    // Lower is better (target 30 < baseline 40); the last 7 days sit higher but flat.
    const f = run([metric({ upper_threshold: 60, readings: series(30, DAY, (i) => (i < 23 ? 30 : 34) + noise(i, 1)) })]);
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('ED Wait Time has been higher than usual for 7 days');
    expect(f[0].dedupe_key).toMatch(/^early-shift:m1:up:/);
  });

  it('does not flag a run in the good direction', () => {
    expect(run([metric({ upper_threshold: 60, readings: series(30, DAY, (i) => (i < 23 ? 34 : 30) + noise(i, 1)) })])).toEqual([]);
  });
});

describe('helpers', () => {
  it('averages readings into buckets', () => {
    const b = buckets([{ value: 1, timestamp: '2026-01-01T01:00:00Z' }, { value: 3, timestamp: '2026-01-01T05:00:00Z' }, { value: 5, timestamp: '2026-01-02T01:00:00Z' }], 'day');
    expect(b.map((x) => x.v)).toEqual([2, 5]);
  });

  it('fits a line', () => {
    const f = fitLine([0, 1, 2, 3], [1, 3, 5, 7]);
    expect(f.slope).toBeCloseTo(2);
    expect(f.r2).toBeCloseTo(1);
  });
});

describe('out of statistical control', () => {
  it('flags a sudden jump beyond the control limits, even inside the spec limit', () => {
    // Stable around 30 (±1), then one day at 38: inside the 45 limit, far outside 3 sigma.
    const f = run([metric({ readings: series(30, DAY, (i) => (i === 27 ? 38 : 30 + noise(i, 2))) })]);
    const spc = f.find((x) => x.dedupe_key.startsWith('early-spc:'))!;
    expect(spc.title).toBe('ED Wait Time is out of statistical control');
    expect(spc.description).toContain('beyond its control limit');
    expect(spc.payload).toMatchObject({ metric_id: 'm1', rule: 1 });
    expect(spc.priority).toBe('medium');
  });
  it('ignores a jump on the good side, and stable data', () => {
    expect(run([metric({ readings: series(30, DAY, (i) => (i === 27 ? 22 : 30 + noise(i, 2))) })])
      .some((x) => x.dedupe_key.startsWith('early-spc:'))).toBe(false);
    expect(run([metric({})]).length).toBe(0);
  });
});

describe('weekly data', () => {
  const WEEK = 7 * DAY;
  it('judges weekly feeds by week, and still treats a feed two weeks behind as live', () => {
    // 26 weeks steady around 72%, then two clearly higher weeks; the newest is 13 days old.
    const readings = series(26, WEEK, (i) => (i < 24 ? 72 + noise(i, 1.5) : 79 + i * 0.05), 13 * DAY);
    const f = run([metric({ name: 'ICU Bed Occupancy (%)', unit: '%', target_value: null, baseline_value: null, upper_threshold: 85, readings })]);
    const spc = f.find((x) => x.dedupe_key.startsWith('early-spc'))!;
    expect(spc).toBeDefined();
    expect(spc.description).toMatch(/^In the week to \d{4}-\d\d-\d\d it reached/);
    expect(spc.description).toMatch(/from the earlier \d+ weeks/);
    expect(spc.payload).toMatchObject({ grain: 'week' });
  });
  it('buckets readings into Monday-start weeks', () => {
    const b = buckets([{ value: 1, timestamp: '2026-12-12T00:00:00Z' }, { value: 3, timestamp: '2026-12-08T00:00:00Z' }], 'week');
    expect(b).toHaveLength(1);
    expect(new Date(b[0].t).toISOString().slice(0, 10)).toBe('2026-12-07');
    expect(b[0].v).toBe(2);
  });
});
