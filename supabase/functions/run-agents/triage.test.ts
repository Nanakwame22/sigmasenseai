import { describe, expect, it } from 'vitest';
import { glitchReason, triageAlerts, type AlertRow, type TimedReading, type TriageMetric } from './triage';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

const alert = (over: Partial<AlertRow>): AlertRow => ({
  id: 'a1', metric_id: 'm1', severity: 'medium', title: 'ED wait high', status: 'new', created_at: ago(1), ...over,
});
const metric = (id: string, name: string, latestDaysAgo: number | null): TriageMetric => ({
  id, name, latest_at: latestDaysAgo === null ? null : ago(latestDaysAgo),
});
const daily = (fromDaysAgo: number, toDaysAgo: number, fn: (i: number) => number): TimedReading[] => {
  const out: TimedReading[] = [];
  for (let d = fromDaysAgo, i = 0; d >= toDaysAgo; d--, i++) out.push({ value: fn(i), timestamp: ago(d) });
  return out;
};
const run = (alerts: AlertRow[], ms: TriageMetric[], rs: Record<string, TimedReading[]> = {}) =>
  triageAlerts(alerts, new Map(ms.map((m) => [m.id, m])), new Map(Object.entries(rs)), NOW);

describe('stale alerts', () => {
  it('proposes dismissing an old alert whose metric stopped reporting', () => {
    const f = run([alert({ created_at: ago(200) })], [metric('m1', 'ED Wait Time', 250)]);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('dismiss_alerts');
    expect(f[0].description).toContain('no readings since');
    expect(f[0].payload.alert_ids).toEqual(['a1']);
    expect(f[0].subject_table).toBe('alerts');
  });

  it('leaves recent alerts and alerts with live data alone', () => {
    expect(run([alert({ created_at: ago(3) })], [metric('m1', 'ED', 250)])).toEqual([]);
    expect(run([alert({ created_at: ago(200) })], [metric('m1', 'ED', 1)])).toEqual([]);
  });

  it('files one proposal per metric for several stale alerts', () => {
    const f = run([
      alert({ id: 'x1', created_at: ago(200) }),
      alert({ id: 'x2', created_at: ago(190) }),
      alert({ id: 'y1', metric_id: 'm2', created_at: ago(200) }),
    ], [metric('m1', 'Bed Occupancy Rate', 250), metric('m2', 'Available Beds', 250)]);
    expect(f).toHaveLength(2);
    expect(f[0].title).toBe('Dismiss 2 stale alerts on Bed Occupancy Rate');
    expect(f[0].payload.alert_ids).toEqual(['x1', 'x2']);
  });

  it('treats a month-old alert with no metric as stale', () => {
    const f = run([alert({ metric_id: null, created_at: ago(40) })], []);
    expect(f[0].description).toContain("isn't linked to a metric");
  });

  it('ignores closed alerts', () => {
    expect(run([alert({ created_at: ago(200), status: 'resolved' })], [metric('m1', 'ED', 250)])).toEqual([]);
  });
});

describe('glitches', () => {
  it('spots a lone spike that went straight back to normal', () => {
    const rs = daily(3, 0, () => 0).flatMap((_, i) => [0, 6, 12, 18].map((h) => ({ value: 30 + ((i + h) % 3), timestamp: new Date(NOW - (3 - i) * DAY + h * 3_600_000 - 12 * 3_600_000).toISOString() })));
    rs[6] = { ...rs[6], value: 400 };
    const why = glitchReason(rs, Date.parse(rs[6].timestamp));
    expect(why).toContain('single reading of 400');
  });

  it('spots many readings sharing one timestamp', () => {
    const t = ago(1);
    const why = glitchReason([1, 2, 3, 4].map((v) => ({ value: v, timestamp: t })), Date.parse(t));
    expect(why).toContain('share the exact same timestamp');
  });

  it('does not call a sustained shift a glitch', () => {
    const rs = daily(3, 0, (i) => (i < 2 ? 30 : 80)).concat(daily(3, 0, (i) => (i < 2 ? 31 : 81)).map((r) => ({ ...r, timestamp: new Date(Date.parse(r.timestamp) + 3_600_000).toISOString() })));
    expect(glitchReason(rs, NOW - DAY)).toBeNull();
  });
});

describe('duplicates', () => {
  it('keeps the most serious, newest alert on a metric and proposes dismissing the rest', () => {
    const f = run([
      alert({ id: 'old-high', severity: 'high', created_at: ago(5) }),
      alert({ id: 'new-high', severity: 'high', created_at: ago(2) }),
      alert({ id: 'low', severity: 'low', created_at: ago(1) }),
    ], [metric('m1', 'ED Wait Time', 0)]);
    const dup = f.find((x) => x.dedupe_key.startsWith('triage-dup'))!;
    expect(dup.payload.keep_alert_id).toBe('new-high');
    expect(dup.payload.alert_ids).toEqual(['old-high', 'low']);
  });

  it('does not count an alert twice when it is already stale', () => {
    const f = run([
      alert({ id: 'x', created_at: ago(200) }),
      alert({ id: 'y', created_at: ago(100) }),
    ], [metric('m1', 'ED', 250)]);
    expect(f.every((x) => x.dedupe_key.startsWith('triage-stale'))).toBe(true);
  });
});

describe('several metrics at once', () => {
  it('groups alerts on different metrics raised within a day', () => {
    const f = run([
      alert({ id: 'a', metric_id: 'm1', severity: 'medium', created_at: ago(2) }),
      alert({ id: 'b', metric_id: 'm2', severity: 'critical', created_at: new Date(NOW - 2 * DAY + 5 * 3_600_000).toISOString() }),
      alert({ id: 'c', metric_id: 'm3', severity: 'low', created_at: ago(9) }),
    ], [metric('m1', 'ED Wait Time', 0), metric('m2', 'Available Beds', 0), metric('m3', 'Labs', 0)]);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('notice');
    expect(f[0].payload.lead_alert_id).toBe('b');
    expect(f[0].priority).toBe('high');
    expect(f[0].description).toContain('ED Wait Time, Available Beds');
  });
});
