import { describe, expect, it } from 'vitest';
import { autoCreateNames, dedupePoints, planDataPoints, type Mapping } from './mapRecords';

// Dates without a zone are UTC (as in the CDC data and on the server).
const parse = (raw: unknown) => { const t = String(raw); const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) || !t.includes('T') ? t : `${t}Z`); return Number.isNaN(d.getTime()) ? null : d; };

// Like the CDC data: one row per week, one column per measure.
const cdcRows = [
  { weekendingdate: '2026-12-05T00:00:00.000', pctinptbedsocc: '78.20', totalconfflunewadm: '1850.0' },
  { weekendingdate: '2026-12-12T00:00:00.000', pctinptbedsocc: '79.59', totalconfflunewadm: '2135.0' },
  { weekendingdate: '2020-08-08T00:00:00.000', pctinptbedsocc: '71.00' }, // flu not reported yet
];
const wide: Mapping[] = [
  { sourceField: 'weekendingdate', destinationType: 'timestamp' },
  { sourceField: 'pctinptbedsocc', destinationType: 'value', targetMetricId: 'm-occ' },
  { sourceField: 'totalconfflunewadm', destinationType: 'value', targetMetricId: 'm-flu' },
];

describe('planDataPoints', () => {
  it('fills several metrics from one wide row, skipping missing cells', () => {
    const r = planDataPoints({ records: cdcRows, mappings: wide, metricsByName: new Map(), parseTimestamp: parse });
    expect(r.points).toHaveLength(5);
    expect(r.points.filter((p) => p.metric_id === 'm-flu').map((p) => p.value)).toEqual([1850, 2135]);
    expect(r.recordsSuccess).toBe(3);
    expect(r.recordsFailed).toBe(0);
    expect(r.latest.get('m-occ')).toEqual({ value: 79.59, timestamp: '2026-12-12T00:00:00.000Z' });
  });
  it('still supports long tables: a metric-name column plus one value column', () => {
    const r = planDataPoints({
      records: [{ metric: 'Wait', value: '41', at: '2026-01-01' }, { metric: '', value: '3', at: '2026-01-01' }, { metric: 'Nope', value: '1', at: '2026-01-01' }],
      mappings: [{ sourceField: 'metric', destinationType: 'metric_name' }, { sourceField: 'value', destinationType: 'value' }, { sourceField: 'at', destinationType: 'timestamp' }],
      metricsByName: new Map([['Wait', 'm-wait']]), parseTimestamp: parse,
    });
    expect(r.points).toEqual([{ metric_id: 'm-wait', value: 41, timestamp: '2026-01-01T00:00:00.000Z' }]);
    expect(r.recordsFailed).toBe(2);
    expect(r.failureSamples.map((f) => f.reason)).toEqual(['Metric name is empty', 'No metric target could be resolved']);
  });
  it('auto-creates metrics named after columns when no target is chosen', () => {
    const mappings: Mapping[] = [{ sourceField: 'Beds', destinationType: 'value' }, { sourceField: 'ICU', destinationType: 'value', targetMetricId: 'm-icu' }];
    expect(autoCreateNames(mappings)).toEqual(['Beds']);
    const r = planDataPoints({ records: [{ Beds: '1,200', ICU: '30' }], mappings, metricsByName: new Map([['Beds', 'm-beds']]), parseTimestamp: parse, now: () => '2026-12-25T00:00:00.000Z' });
    expect(r.points.map((p) => [p.metric_id, p.value])).toEqual([['m-beds', 1200], ['m-icu', 30]]);
  });
  it('skips rows with nothing reported in the mapped columns, instead of failing them', () => {
    const flu: Mapping[] = [wide[0], wide[2]];
    const r = planDataPoints({ records: cdcRows, mappings: flu, metricsByName: new Map(), parseTimestamp: parse });
    expect(r.points).toHaveLength(2);
    expect(r.recordsSuccess).toBe(2);
    expect(r.recordsFailed).toBe(0);
    expect(r.recordsEmpty).toBe(1);
  });
  it('counts a row as failed only when none of its values could be stored', () => {
    const r = planDataPoints({ records: [{ weekendingdate: '2026-01-03', pctinptbedsocc: 'n/a' }], mappings: wide, metricsByName: new Map(), parseTimestamp: parse });
    expect(r.recordsFailed).toBe(1);
    expect(r.failureSamples[0].reason).toBe('Mapped value is not numeric');
  });
});

describe('dedupePoints', () => {
  it('skips readings already stored, updates corrected ones, adds new ones', () => {
    const points = [
      { metric_id: 'm', value: 78.2, timestamp: '2026-12-05T00:00:00.000Z' },  // unchanged
      { metric_id: 'm', value: 79.7, timestamp: '2026-12-12T00:00:00.000Z' },  // CDC revised 79.59 → 79.7
      { metric_id: 'm', value: 80.1, timestamp: '2026-12-19T00:00:00.000Z' },  // new week
      { metric_id: 'm', value: 80.1, timestamp: '2026-12-19T00:00:00.000Z' },  // same reading twice
    ];
    const existing = [
      { id: 'r1', metric_id: 'm', timestamp: '2026-12-05T00:00:00+00:00', value: '78.2' },
      { id: 'r2', metric_id: 'm', timestamp: '2026-12-12T00:00:00+00:00', value: 79.59 },
    ];
    const r = dedupePoints(points, existing);
    expect(r.inserts).toEqual([points[2]]);
    expect(r.updates).toEqual([{ id: 'r2', value: 79.7 }]);
    expect(r.unchanged).toBe(1);
  });
});
