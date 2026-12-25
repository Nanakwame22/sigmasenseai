// Savings ledger: turns a project's measured improvement into money, and
// only counts it when the data proves the improvement.
//
// A value model says what one unit of improvement in a metric is worth per
// period (e.g. each point off the no-show rate is worth $2,000 a month).
// The metric's daily averages before the change date are compared with
// those after it (after a settling week), using the shared before/after
// test. Savings are 'validated' only when that test says the metric
// improved; the money uses the conservative end of the 95% interval for
// the change (the end nearest zero), so it is not overstated.
import { beforeAfter, type BeforeAfterResult } from './stats.ts';

export type ValuePeriod = 'day' | 'week' | 'month' | 'year';
export const PERIODS_PER_YEAR: Record<ValuePeriod, number> = { day: 365, week: 52, month: 12, year: 1 };

export type SavingsStatus = 'validated' | 'not_proven' | 'reversed' | 'pending' | 'unknown_direction';

const DAY = 86_400_000;
export const BEFORE_DAYS = 90;
export const SETTLE_DAYS = 7;
export const AFTER_DAYS = 180;

export interface SavingsInput {
  readings: Array<{ value: number; timestamp: string }>;
  changeDate: string; // YYYY-MM-DD
  lowerIsBetter: boolean | null;
  valuePerUnit: number;
  period: ValuePeriod;
  oneTimeCost: number;
  nowMs: number;
}

export interface SavingsResult {
  status: SavingsStatus;
  test: BeforeAfterResult;
  /** Average improvement in metric units (positive = better), when measurable. */
  improvement: number | null;
  /** Conservative improvement: the 95% interval bound nearest zero (Welch), else the average. */
  conservativeImprovement: number | null;
  /** Yearly value of the validated improvement (conservative). 0 unless validated. */
  annualValue: number;
  /** Validated value earned since the change went live (after the settling week). */
  valueToDate: number;
  /** (annualValue − one-time cost) / one-time cost; null without a cost. */
  roi: number | null;
  /** Months for the yearly value to repay the one-time cost; null without both. */
  paybackMonths: number | null;
  /** What the value would be if the average improvement held (shown for not-yet-proven projects). */
  potentialAnnualValue: number | null;
  beforeDays: number;
  afterDays: number;
}

function dailyMeans(readings: SavingsInput['readings'], from: number, to: number): number[] {
  const by = new Map<number, { s: number; n: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp), v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v) || t < from || t >= to) continue;
    const k = Math.floor(t / DAY);
    const e = by.get(k) ?? { s: 0, n: 0 };
    e.s += v; e.n++;
    by.set(k, e);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => e.s / e.n);
}

/** The reading window a valuation needs, for fetching. */
export function readingWindow(changeDate: string, nowMs: number) {
  const change = Date.parse(`${changeDate}T00:00:00Z`);
  return { from: change - BEFORE_DAYS * DAY, to: Math.min(nowMs, change + (SETTLE_DAYS + AFTER_DAYS) * DAY) };
}

export function valueSavings(input: SavingsInput): SavingsResult {
  const change = Date.parse(`${input.changeDate}T00:00:00Z`);
  const afterStart = change + SETTLE_DAYS * DAY;
  const before = dailyMeans(input.readings, change - BEFORE_DAYS * DAY, change);
  const after = dailyMeans(input.readings, afterStart, Math.min(input.nowMs + 1, afterStart + AFTER_DAYS * DAY));
  const test = beforeAfter(before, after, { lowerIsBetter: input.lowerIsBetter, minN: 7 });
  const perYear = PERIODS_PER_YEAR[input.period] * input.valuePerUnit;
  const base = { test, beforeDays: before.length, afterDays: after.length };
  const none = { improvement: null, conservativeImprovement: null, annualValue: 0, valueToDate: 0, roi: null, paybackMonths: null, potentialAnnualValue: null };

  if (test.verdict === 'not_enough_data') return { status: 'pending', ...base, ...none };
  if (test.verdict === 'unknown_direction' || input.lowerIsBetter === null) return { status: 'unknown_direction', ...base, ...none };

  // Positive = better.
  const sign = input.lowerIsBetter ? -1 : 1;
  const improvement = sign * (test.after! - test.before!);
  const potentialAnnualValue = improvement > 0 ? improvement * perYear : null;

  if (test.verdict !== 'improved') {
    return { status: test.verdict === 'worse' ? 'reversed' : 'not_proven', ...base, ...none, improvement, potentialAnnualValue };
  }

  // Conservative: the CI bound for (after − before) nearest zero, in the better direction.
  let conservative = improvement;
  if (test.ciLower !== undefined && test.ciUpper !== undefined) {
    const bounds = [sign * test.ciLower, sign * test.ciUpper].filter((b) => b > 0);
    conservative = bounds.length ? Math.min(...bounds) : improvement;
  }
  const annualValue = conservative * perYear;
  const earnedDays = Math.max(0, (input.nowMs - afterStart) / DAY);
  const valueToDate = annualValue * Math.min(earnedDays, 3650) / 365;
  const cost = input.oneTimeCost > 0 ? input.oneTimeCost : 0;
  return {
    status: 'validated',
    ...base,
    improvement,
    conservativeImprovement: conservative,
    annualValue,
    valueToDate,
    roi: cost > 0 ? (annualValue - cost) / cost : null,
    paybackMonths: cost > 0 && annualValue > 0 ? cost / (annualValue / 12) : null,
    potentialAnnualValue,
  };
}
