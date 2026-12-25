import { describe, expect, it } from 'vitest';
import { benjaminiHochberg, categorize, findDrivers, fishboneFromDrivers, type SeriesInput } from './drivers';

/** Deterministic pseudo-random numbers (mulberry32), so tests never flake. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
  };
}

const DAY = 86_400_000;
const START = Date.parse('2026-08-01T12:00:00Z');
const series = (id: string, name: string, values: number[], step = DAY): SeriesInput => ({
  id, name, unit: null, readings: values.map((v, i) => ({ value: v, timestamp: new Date(START + i * step).toISOString() })),
});

const N = 90;
const r1 = rng(1), r2 = rng(2), r3 = rng(3), r4 = rng(4);
// Staffing: a random walk.
const staff: number[] = [];
for (let i = 0, s = 85; i < N; i++) { s += r1() * 4; staff.push(s); }
// Wait time follows staffing changes 2 days later, plus noise.
const wait = staff.map((_, i) => 40 + (i >= 2 ? (staff[i - 2] - 85) * 1.5 : 0) + r2() * 3);
// Unrelated noise.
const noise = Array.from({ length: N }, () => 50 + r3() * 10);
// Shares only an upward trend with wait time (levels correlate, changes don't).
const trend = Array.from({ length: N }, (_, i) => 10 + i * 0.3 + r4() * 2);

describe('findDrivers', () => {
  const target = series('w', 'ED Wait Time', wait);
  const result = findDrivers(target, [
    target, series('s', 'Staff Utilization (%)', staff), series('n', 'Gift Shop Sales', noise), series('t', 'Website Visits', trend),
  ]);

  it('finds the real driver at the right lag, in the right direction', () => {
    expect(result.grain).toBe('day');
    expect(result.tested).toBe(3); // the target itself is skipped
    const top = result.drivers[0];
    expect(top.id).toBe('s');
    expect(top.lag).toBe(2);
    expect(top.sameDirection).toBe(true);
    expect(top.q).toBeLessThan(0.01);
    expect(top.category).toBe('People');
    expect(top.evidence).toMatch(/^When Staff Utilization \(%\) rises, ED Wait Time strongly tends to rise 2 days later \(r = 0\.\d\d, p < 0\.001, \d+ days of changes\)\.$/);
  });
  it('does not report noise, or a metric that merely shares a trend', () => {
    expect(result.drivers.map((d) => d.id)).toEqual(['s']);
  });
  it('explains when there is too little data, and uses hours when days are too few', () => {
    const short = findDrivers(series('w', 'Wait', wait.slice(0, 5)), [series('s', 'Staff', staff.slice(0, 5))]);
    expect(short.grain).toBeNull();
    expect(short.reason).toMatch(/needs at least 11 days/);
    const hourly = findDrivers(series('w', 'Wait', wait, 3_600_000), [series('s', 'Staff', staff, 3_600_000)]);
    expect(hourly.grain).toBe('hour');
    expect(hourly.drivers[0]?.lag).toBe(2);
  });
  it('uses weeks for weekly feeds (e.g. CDC data stamped each Saturday)', () => {
    const sat = Date.parse('2024-01-06T00:00:00Z');
    const weekly = (id: string, name: string, values: number[]): SeriesInput => ({
      id, name, unit: null, readings: values.map((v, i) => ({ value: v, timestamp: new Date(sat + i * 7 * DAY).toISOString() })),
    });
    const r = findDrivers(weekly('w', 'ICU Bed Occupancy (%)', wait), [weekly('s', 'Flu Admissions', staff), weekly('n', 'Noise', noise)]);
    expect(r.grain).toBe('week');
    expect(r.drivers[0].id).toBe('s');
    expect(r.drivers[0].lag).toBe(2);
    expect(r.drivers[0].q).toBeLessThan(0.001);
    expect(r.drivers[0].evidence).toMatch(/2 weeks later .* weeks of changes/);
  });
});

describe('helpers', () => {
  it('Benjamini–Hochberg matches the textbook example', () => {
    // p = 0.01, 0.04, 0.03, 0.005 → q = 0.02, 0.04, 0.04, 0.02
    const q = benjaminiHochberg([0.01, 0.04, 0.03, 0.005]);
    expect(q.map((x) => Number(x.toFixed(3)))).toEqual([0.02, 0.04, 0.04, 0.02]);
  });
  it('sorts metrics into fishbone categories by name', () => {
    expect(categorize('Staff Utilization (%)')).toBe('People');
    expect(categorize('Patients Arrived')).toBe('Environment');
    expect(categorize('Bed Occupancy Rate')).toBe('Equipment');
    expect(categorize('Avg Length of Stay (min)')).toBe('Process');
  });
  it('builds a fishbone draft with confirmed drivers as validated causes', () => {
    const drivers = findDrivers(series('w', 'ED Wait Time', wait), [series('s', 'Staff Utilization (%)', staff)]).drivers;
    const fb = fishboneFromDrivers(drivers);
    expect(fb.map((c) => c.name)).toEqual(['People', 'Process', 'Equipment', 'Materials', 'Environment', 'Management', 'Measurement']);
    expect(fb[0].causes[0]).toMatchObject({ title: 'Staff Utilization (%) (leads by 2 days)', validated: true, metric_id: 's' });
    expect(fb[1].causes).toEqual([]);
  });
});

describe('shared daily rhythm', () => {
  it('does not link metrics that only share the same time-of-day pattern', () => {
    // 10 days, 8am–5pm: both peak at noon, otherwise independent noise.
    const shape = [0, 4, 8, 11, 14, 10, 7, 5, 6, 9];
    const ra = rng(11), rb = rng(12);
    const hours: Array<{ t: number; a: number; b: number }> = [];
    for (let d = 0; d < 10; d++) for (let h = 0; h < 10; h++) {
      hours.push({ t: Date.parse('2026-08-01T08:00:00Z') + d * DAY + h * 3_600_000, a: 50 + shape[h] * 2 + ra() * 3, b: 80 + shape[h] + rb() * 2 });
    }
    const mk = (id: string, name: string, key: 'a' | 'b'): SeriesInput => ({
      id, name, unit: null, readings: hours.map((x) => ({ value: x[key], timestamp: new Date(x.t).toISOString() })),
    });
    const r = findDrivers(mk('a', 'Avg Length of Stay (min)', 'a'), [mk('b', 'Staff Utilization (%)', 'b')]);
    // Either too little is left after removing the rhythm, or nothing links: never a false driver.
    expect(r.drivers).toEqual([]);
  });
});

describe('repeating patterns', () => {
  it('explains instead of reporting drivers when a metric is just a repeated daily pattern', () => {
    // Like the Texas Heath sample: the same shape every day, nudged up by 1 a day.
    const shape = [94, 101, 109, 116, 123, 118, 112, 108, 110, 117];
    const other = [36, 41, 45, 49, 51, 48, 46, 44, 45, 47];
    const mk = (id: string, name: string, base: number[]): SeriesInput => ({
      id, name, unit: null,
      readings: Array.from({ length: 90 }, (_, i) => ({
        value: base[i % 10] + Math.floor(i / 10),
        timestamp: new Date(Date.parse('2025-01-01T08:00:00Z') + Math.floor(i / 10) * DAY + (i % 10) * 3_600_000).toISOString(),
      })),
    });
    const r = findDrivers(mk('los', 'Avg Length of Stay (min)', shape), [mk('pt', 'Patients Treated', other)]);
    expect(r.drivers).toEqual([]);
    expect(r.reason).toMatch(/regular time-of-day pattern/);
  });
});

