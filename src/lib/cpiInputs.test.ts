import { describe, expect, it } from 'vitest';
import { resolveCPIInputs, type InputMetric, type InputPoint } from './cpiInputs';

const metric = (over: Partial<InputMetric>): InputMetric => ({
  id: 'm1', name: 'Something', unit: null, current_value: null, target_value: null, ...over,
});
const point = (metric_id: string, value: number, timestamp = '2026-12-01T00:00:00Z'): InputPoint => ({ metric_id, value, timestamp });

describe('resolveCPIInputs', () => {
  it('uses a metric with the standard name as is', () => {
    const r = resolveCPIInputs(
      [metric({ id: 'w', name: 'ED Wait Time', unit: 'minutes', current_value: 19.6, target_value: 30 })],
      [point('w', 19.6)],
      [],
    );
    expect(r.metrics).toEqual([expect.objectContaining({ id: 'w', name: 'ED Wait Time', current_value: 19.6, target_value: 30 })]);
    expect(r.points).toEqual([expect.objectContaining({ metric_id: 'w', value: 19.6 })]);
    expect(r.sources.get('ED Wait Time')).toEqual({ metricId: 'w', metricName: 'ED Wait Time', via: 'name' });
  });

  it('ignores metrics that neither match a name nor are mapped', () => {
    const r = resolveCPIInputs([metric({ id: 'x', name: 'Patients Treated', current_value: 54 })], [point('x', 54)], []);
    expect(r.metrics).toEqual([]);
    expect(r.points).toEqual([]);
  });

  it('copies a mapped metric under the input name, converting minutes to hours', () => {
    const r = resolveCPIInputs(
      [metric({ id: 'los', name: 'Avg Length of Stay (min)', current_value: 120, target_value: 0 })],
      [point('los', 120), point('los', 90, '2026-11-30T00:00:00Z')],
      [{ input_key: 'LOS Average Hours', metric_id: 'los', scale: 1 / 60 }],
    );
    expect(r.metrics).toHaveLength(1);
    const [m] = r.metrics;
    expect(m).toEqual(expect.objectContaining({ name: 'LOS Average Hours', unit: 'hours', current_value: 2 }));
    // No target set (0) → the input's default, 24 hours.
    expect(m.target_value).toBe(24);
    expect(m.id).not.toBe('los');
    expect(r.points.map(p => [p.metric_id, p.value])).toEqual([[m.id, 2], [m.id, 1.5]]);
    expect(r.sources.get('LOS Average Hours')?.via).toBe('mapping');
  });

  it('scales the metric’s own target too', () => {
    const r = resolveCPIInputs(
      [metric({ id: 'rr', name: '30-Day Readmission Probability', unit: '%', current_value: 14, target_value: 8 })],
      [],
      [{ input_key: 'Readmission Risk', metric_id: 'rr', scale: 0.01 }],
    );
    expect(r.metrics[0].current_value).toBeCloseTo(0.14);
    expect(r.metrics[0].target_value).toBeCloseTo(0.08);
  });

  it('a mapping wins over a metric that has the standard name', () => {
    const r = resolveCPIInputs(
      [
        metric({ id: 'old', name: 'Readmission Risk', current_value: 0.99 }),
        metric({ id: 'new', name: '30-Day Readmission Probability', current_value: 9 }),
      ],
      [point('old', 0.99), point('new', 9)],
      [{ input_key: 'Readmission Risk', metric_id: 'new', scale: 0.01 }],
    );
    expect(r.metrics).toHaveLength(1);
    expect(r.metrics[0].current_value).toBeCloseTo(0.09);
    expect(r.points.every(p => p.metric_id === r.metrics[0].id)).toBe(true);
  });

  it('one metric mapped to two inputs keeps their readings apart', () => {
    const r = resolveCPIInputs(
      [metric({ id: 'b', name: 'Beds', current_value: 12 })],
      [point('b', 12)],
      [
        { input_key: 'Available Beds', metric_id: 'b', scale: 1 },
        { input_key: 'Occupied Beds', metric_id: 'b', scale: 1 },
      ],
    );
    expect(new Set(r.metrics.map(m => m.id)).size).toBe(2);
    expect(r.points).toHaveLength(2);
  });

  it('skips mappings to unknown inputs or to metrics it was not given', () => {
    const r = resolveCPIInputs(
      [metric({ id: 'a', name: 'Anything' })],
      [],
      [
        { input_key: 'Not An Input', metric_id: 'a', scale: 1 },
        { input_key: 'ED Wait Time', metric_id: 'missing', scale: 1 },
      ],
    );
    expect(r.metrics).toEqual([]);
  });
});
