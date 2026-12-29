import { expect, test, vi } from 'vitest';
import { controlReport, coverage, currentReading, validReading } from './reporting';

vi.mock('./supabase', () => ({ supabase: {} }));

const points = Array.from({ length: 20 }, (_, i) => ({
  value: [75, 76, 79, 74, 76, 75, 75, 73, 76, 78, 77, 76, 74, 72, 77, 74, 74, 75, 78, 76][i],
  timestamp: new Date(Date.UTC(2025, 0, i + 1)).toISOString(),
}));
const last = points[19];
const status = { last_at: last.timestamp, is_stale: false };
const stale = { ...status, is_stale: true };

test('configured definitions are separate from overdue and reporting series', () => {
  expect(coverage(22, { a: status, b: status, c: stale }, new Map([['a', last], ['b', last]]))).toBe('2 within update window · 1 overdue · 19 awaiting readings');
  expect(coverage(22, undefined, new Map())).toBe('Coverage unavailable');
  expect(coverage(1, {}, new Map([['a', last]]))).toContain('1 unverified');
  expect(coverage(1, {}, new Map())).toContain('1 awaiting readings');
});

test('missing, malformed and future observations cannot become zero', () => {
  for (const value of [null, '', '  ', false, NaN, Infinity, undefined]) {
    expect(validReading({ ...last, value })).toBe(false);
  }
  expect(validReading({ ...last, timestamp: 'invalid' })).toBe(false);
  expect(validReading(last, 0)).toBe(false);
  expect(currentReading({ ...last, value: 0 }, status)).toBe(0);
  expect(currentReading(undefined, status)).toBeNull();
  expect(currentReading(last, stale)).toBeNull();
  expect(currentReading(points[0], status)).toBeNull();
});

test('no automatic limits, signals or target verdict without usable history', () => {
  for (const series of [[], [last], points.slice(1), points.map(p => ({ ...p, value: 5 }))]) {
    expect(controlReport(series, status, 'Patient Satisfaction Score', 90)).toMatchObject({
      limits: null, signals: null, comparison: null, reason: expect.any(String),
    });
  }
  for (const info of [undefined, stale]) {
    expect(controlReport(points, info, 'Patient Satisfaction Score', 90).limits).toBeNull();
  }
});

test('a process can be inside its limits and still miss its target', () => {
  const report = controlReport(points, status, 'Patient Satisfaction Score', 90);
  expect(report.signals).toBe(0);
  expect(report.comparison).toBe('Outside target');
  expect(controlReport(points, status, 'Wait time', 90).comparison).toBe('Meeting target');
  expect(controlReport(points, status, 'Wait time', 0).comparison).toBe('No target set');
  expect(controlReport(points, status, 'Gauge', 90).comparison).toBe('Target direction unknown');
});
