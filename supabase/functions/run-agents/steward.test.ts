import { describe, expect, it } from 'vitest';
import { CPI_INPUTS } from '../../../src/lib/cpiInputs';
import { STEWARD_CPI_INPUTS, stewardReview, typicalGap, unitKind, type StewardMetric, type StewardReading } from './steward';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');

/** n readings, one every `every` ms, the newest `endAgo` ms before NOW. */
const series = (n: number, every: number, endAgo: number, value: (i: number) => number = () => 10): StewardReading[] =>
  Array.from({ length: n }, (_, i) => ({ value: value(i), timestamp: new Date(NOW - endAgo - i * every).toISOString() }));

const metric = (over: Partial<StewardMetric>): StewardMetric => ({
  id: 'm1', name: 'ED Wait Time', unit: 'minutes', target_value: 30, data_source_id: null,
  created_at: new Date(NOW - 400 * DAY).toISOString(), recent: series(50, HOUR, HOUR, () => 25), ...over,
});
const review = (ms: StewardMetric[], mappings: Array<{ input_key: string; metric_id: string }> = []) =>
  stewardReview(ms, mappings, new Map([['src1', 'Epic export']]), NOW);
const byKey = (fs: ReturnType<typeof review>, prefix: string) => fs.filter((f) => f.dedupe_key.startsWith(prefix));

describe('stopped feeds', () => {
  it('flags an hourly feed that has been quiet for days, once per outage', () => {
    const f = byKey(review([metric({ recent: series(50, HOUR, 5 * DAY), data_source_id: 'src1' })]), 'steward-silent');
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('ED Wait Time stopped reporting');
    expect(f[0].description).toContain('normally hourly');
    expect(f[0].description).toContain('from Epic export');
    expect(f[0].priority).toBe('high');
    // Same outage, later run: same key, so it isn't filed again.
    const later = stewardReview([metric({ recent: series(50, HOUR, 5 * DAY), data_source_id: 'src1' })], [], new Map(), NOW + DAY);
    expect(byKey(later, 'steward-silent')[0].dedupe_key).toBe(f[0].dedupe_key);
  });

  it('leaves live feeds and slow-but-normal feeds alone', () => {
    expect(byKey(review([metric({})]), 'steward-silent')).toEqual([]);
    // Weekly metric, last reading 10 days ago: within 3 normal gaps.
    expect(byKey(review([metric({ recent: series(10, 7 * DAY, 10 * DAY) })]), 'steward-silent')).toEqual([]);
  });

  it('groups several stopped metrics into one notice, medium priority when old', () => {
    const f = byKey(review([
      metric({ id: 'a', name: 'Beds', recent: series(50, HOUR, 200 * DAY) }),
      metric({ id: 'b', name: 'LOS', recent: series(50, HOUR, 210 * DAY) }),
    ]), 'steward-silent');
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('2 metrics stopped reporting');
    expect(f[0].priority).toBe('medium');
    expect(f[0].payload.metric_ids).toEqual(['a', 'b']);
  });
});

describe('never reported', () => {
  it('lists old metrics with no readings, but gives new ones a week', () => {
    const f = byKey(review([
      metric({ id: 'e1', name: 'Lab Turnaround Time', recent: [] }),
      metric({ id: 'e2', name: 'Brand new', recent: [], created_at: new Date(NOW - 2 * DAY).toISOString() }),
    ]), 'steward-empty');
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('Lab Turnaround Time has never received data');
    expect(f[0].priority).toBe('low');
  });
});

describe('unit mix-ups', () => {
  it('catches a target on a different scale from the readings', () => {
    const f = byKey(review([metric({ name: 'Readmission Prevention Risk Score', unit: 'score', target_value: 65, recent: series(50, HOUR, HOUR, () => 0.15) })]), 'steward-units');
    expect(f).toHaveLength(1);
    expect(f[0].description).toContain('the target is 65 but readings are around 0.15');
    expect(f[0].priority).toBe('medium');
  });

  it('catches a percent metric holding fractions, and a missing unit the name gives away', () => {
    const f = byKey(review([
      metric({ id: 'p', name: 'Occupancy', unit: '%', target_value: null, recent: series(50, HOUR, HOUR, (i) => 0.7 + (i % 3) / 100) }),
      metric({ id: 'q', name: 'Avg Length of Stay (min)', unit: '', target_value: 0, recent: series(30, DAY, HOUR, () => 120) }),
    ]), 'steward-units');
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('2 metrics have unit problems');
    expect(f[0].description).toContain('looks like a fraction');
    expect(f[0].description).toContain('the name says minutes');
  });

  it('says nothing about consistent metrics', () => {
    expect(byKey(review([metric({})]), 'steward-units')).toEqual([]);
  });
});

describe('CPI data sources', () => {
  it('proposes a renamed length-of-stay metric in minutes, scaled to hours', () => {
    const f = byKey(review([metric({ id: 'los', name: 'Avg Length of Stay (min)', unit: '', target_value: 0, recent: series(30, DAY, HOUR, () => 120) })]), 'steward-cpi');
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('set_cpi_mapping');
    expect(f[0].payload).toMatchObject({ input_key: 'LOS Average Hours', metric_id: 'los', scale: 1 / 60, unit_label: 'Minutes' });
    expect(f[0].description).toContain('scale of 1/60');
    expect(f[0].dedupe_key).toBe('steward-cpi:los-average-hours:los');
  });

  it('skips inputs that are mapped or fed by a metric with the standard name', () => {
    const los = metric({ id: 'los', name: 'Avg Length of Stay (min)', unit: '', recent: series(30, DAY, HOUR, () => 120) });
    expect(byKey(review([los], [{ input_key: 'LOS Average Hours', metric_id: 'x' }]), 'steward-cpi')).toEqual([]);
    const standard = metric({ id: 's', name: 'LOS Average Hours', unit: 'hours', recent: series(30, DAY, HOUR, () => 20) });
    expect(byKey(review([los, standard]), 'steward-cpi')).toEqual([]);
  });

  it('reads a readmission percent from the values, and ignores scores and ED length of stay', () => {
    const f = byKey(review([
      metric({ id: 'r', name: '30-Day Readmission Rate', unit: '', target_value: 8, recent: series(30, DAY, HOUR, () => 11) }),
      metric({ id: 'x', name: 'Readmission Prevention Risk Score', unit: 'score', recent: series(30, DAY, HOUR, () => 0.2) }),
      metric({ id: 'y', name: 'Emergency Department Length of Stay (LOS)', unit: 'Hours', recent: series(30, DAY, HOUR, () => 4) }),
    ]), 'steward-cpi');
    expect(f).toHaveLength(1);
    expect(f[0].payload).toMatchObject({ input_key: 'Readmission Risk', metric_id: 'r', scale: 0.01 });
  });

  it("doesn't guess a scale when the unit is unknown, or propose metrics with no data", () => {
    expect(byKey(review([
      metric({ id: 'w', name: 'ED Average Wait', unit: '', recent: series(30, DAY, HOUR, () => 40) }),
      metric({ id: 'z', name: 'ED Average Wait Time', unit: 'min', recent: [] }),
    ]), 'steward-cpi')).toEqual([]);
  });
});

describe('helpers', () => {
  it('reads units from the unit field first, then the name', () => {
    expect(unitKind('min', 'x')).toBe('minutes');
    expect(unitKind('Hours', 'x')).toBe('hours');
    expect(unitKind('', 'No-Show Rate (%)')).toBe('percent');
    expect(unitKind(null, 'Patients Arrived')).toBeNull();
    expect(unitKind('beds', 'Wait (min)')).toBeNull();
  });

  it('measures the normal gap between readings', () => {
    expect(typicalGap(series(10, HOUR, 0))).toBe(HOUR);
    expect(typicalGap(series(2, HOUR, 0))).toBeNull();
  });

  it('matches the app’s CPI inputs and unit conversions', () => {
    expect(STEWARD_CPI_INPUTS.map((i) => i.key).sort()).toEqual(CPI_INPUTS.map((i) => i.key).sort());
    for (const app of CPI_INPUTS) {
      const mine = STEWARD_CPI_INPUTS.find((i) => i.key === app.key)!;
      expect(mine.domains).toEqual(app.domains);
      const scales = mine.units ? Object.values(mine.units).map((u) => `${u!.label}=${u!.scale}`).sort() : [`${app.units[0].label}=1`];
      expect(scales).toEqual(app.units.map((u) => `${u.label}=${u.scale}`).sort());
    }
  });
});
