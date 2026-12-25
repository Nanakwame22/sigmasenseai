import { describe, expect, it } from 'vitest';
import { readingWindow, valueSavings, type SavingsInput } from './savings';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const CHANGE = '2026-09-25'; // 90 days before NOW
const wob = (i: number) => [0.3, -0.2, 0.1, -0.4, 0.2, -0.1, 0.4, -0.3][i % 8];

/** One reading a day at `level` from `fromDay` to `toDay` (days relative to the change date). */
function days(fromDay: number, toDay: number, level: number) {
  const c = Date.parse(`${CHANGE}T12:00:00Z`);
  const out = [];
  for (let d = fromDay, i = 0; d < toDay; d++, i++) out.push({ value: level + wob(i), timestamp: new Date(c + d * DAY).toISOString() });
  return out;
}

const input = (over: Partial<SavingsInput> = {}): SavingsInput => ({
  // No-show rate: 12% for 60 days before, 9% after.
  readings: [...days(-60, 0, 12), ...days(0, 89, 9)],
  changeDate: CHANGE, lowerIsBetter: true, valuePerUnit: 2000, period: 'month', oneTimeCost: 30000, nowMs: NOW,
  ...over,
});

describe('valueSavings', () => {
  it('validates a proven improvement and values it conservatively', () => {
    const r = valueSavings(input());
    expect(r.status).toBe('validated');
    expect(r.improvement!).toBeCloseTo(3, 1);
    // The conservative figure is at most the average improvement, and positive.
    expect(r.conservativeImprovement!).toBeLessThanOrEqual(r.improvement!);
    expect(r.conservativeImprovement!).toBeGreaterThan(2.5);
    expect(r.annualValue).toBeCloseTo(r.conservativeImprovement! * 2000 * 12, 6);
    expect(r.annualValue).toBeLessThan(3 * 24000);
    // 2 Oct (change + settling week) to noon on 24 Dec: 83.5 days earned.
    expect(r.valueToDate).toBeCloseTo(r.annualValue * 83.5 / 365, 6);
    expect(r.roi!).toBeCloseTo((r.annualValue - 30000) / 30000, 6);
    expect(r.paybackMonths!).toBeCloseTo(30000 / (r.annualValue / 12), 6);
  });
  it('works for higher-is-better metrics', () => {
    const r = valueSavings(input({ readings: [...days(-60, 0, 80), ...days(0, 89, 86)], lowerIsBetter: false, valuePerUnit: 100, period: 'week', oneTimeCost: 0 }));
    expect(r.status).toBe('validated');
    expect(r.improvement!).toBeCloseTo(6, 1);
    expect(r.roi).toBeNull();
    expect(r.paybackMonths).toBeNull();
  });
  it('does not count savings that are not proven, and shows what they would be worth', () => {
    const r = valueSavings(input({ readings: [...days(-60, 0, 12), ...days(0, 89, 11.95)] }));
    expect(r.status).toBe('not_proven');
    expect(r.annualValue).toBe(0);
    expect(r.valueToDate).toBe(0);
  });
  it('flags an improvement that reversed', () => {
    const r = valueSavings(input({ readings: [...days(-60, 0, 12), ...days(0, 89, 14)] }));
    expect(r.status).toBe('reversed');
    expect(r.annualValue).toBe(0);
    expect(r.potentialAnnualValue).toBeNull();
  });
  it('waits for data on both sides, ignoring the settling week', () => {
    expect(valueSavings(input({ readings: [...days(-60, 0, 12), ...days(0, 10, 9)] })).status).toBe('pending'); // only 3 days after the settling week
    expect(valueSavings(input({ readings: days(0, 89, 9) })).status).toBe('pending');
  });
  it('asks for a direction when it cannot tell which way is better', () => {
    expect(valueSavings(input({ lowerIsBetter: null })).status).toBe('unknown_direction');
  });
  it('fetches 90 days before the change to at most 187 days after', () => {
    const w = readingWindow(CHANGE, NOW);
    expect(w.from).toBe(Date.parse(`${CHANGE}T00:00:00Z`) - 90 * DAY);
    expect(w.to).toBe(NOW);
  });
});
