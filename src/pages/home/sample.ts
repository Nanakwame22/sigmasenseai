/**
 * Sample data for the homepage walkthrough. Deterministic (seeded) so every
 * visitor sees the same numbers, and always labelled "Sample data" on the page.
 * Not customer data. Every figure shown on the page is computed from here.
 */

export type KpiKey = 'ed' | 'lab' | 'readmit';
export type WindowDays = 7 | 30 | 90;

export interface Day {
  date: Date;
  value: number;     // KPI value in the KPI's unit
  driver: number;    // night-shift nurses on duty (ED), analyzers online (lab), discharge calls made (readmit)
  note?: string;     // known event on this day
}

export interface KpiDef {
  key: KpiKey;
  name: string;          // as written in the product
  short: string;
  unit: string;
  unitLong: string;
  site: string;
  driverName: string;
  driverUnit: string;
  threshold: number;     // control limit used in the product
  higherIsWorse: boolean;
  decimals: number;
}

export const KPIS: Record<KpiKey, KpiDef> = {
  ed: {
    key: 'ed', name: 'ED wait time', short: 'ED wait', unit: 'min', unitLong: 'minutes, door to provider',
    site: 'Main campus emergency department', driverName: 'Night-shift nurses on duty', driverUnit: 'nurses',
    threshold: 55, higherIsWorse: true, decimals: 0,
  },
  lab: {
    key: 'lab', name: 'Lab turnaround', short: 'Lab TAT', unit: 'min', unitLong: 'minutes, order to result',
    site: 'Core laboratory, stat orders', driverName: 'Analyzers online', driverUnit: 'analyzers',
    threshold: 60, higherIsWorse: true, decimals: 0,
  },
  readmit: {
    key: 'readmit', name: '30-day readmissions', short: 'Readmits', unit: '%', unitLong: 'percent of discharges',
    site: 'Medicine and cardiology wards', driverName: 'Follow-up calls completed', driverUnit: 'calls',
    threshold: 14, higherIsWorse: true, decimals: 1,
  },
};

const END = new Date(Date.UTC(2026, 11, 20)); // 20 Dec 2026
const DAYS = 90;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(key: KpiKey): Day[] {
  const r = rng(key === 'ed' ? 11 : key === 'lab' ? 23 : 37);
  const out: Day[] = [];
  for (let i = 0; i < DAYS; i++) {
    const date = new Date(END.getTime() - (DAYS - 1 - i) * 86400000);
    const late = i >= DAYS - 30; // staffing change in the last 30 days
    const noise = r() - 0.5;
    if (key === 'ed') {
      const driver = Math.round((late ? 9 - (i - (DAYS - 30)) / 12 : 10) + (r() - 0.5) * 1.6);
      let value = 92 - driver * 4.6 + noise * 7;
      let note: string | undefined;
      if (i === DAYS - 12) { value += 24; note = 'EHR downtime, 6 hours'; }
      out.push({ date, value: Math.round(value), driver, note });
    } else if (key === 'lab') {
      const driver = Math.round(4 + (r() - 0.5) * 0.9 - (i === DAYS - 20 || i === DAYS - 19 ? 1 : 0));
      let value = 58 - driver * 3.2 + noise * 8 + (late ? 2 : 0);
      let note: string | undefined;
      if (i === DAYS - 20) { value += 14; note = 'Analyzer 3 offline for service'; }
      out.push({ date, value: Math.round(value), driver, note });
    } else {
      const driver = Math.round(38 + (r() - 0.5) * 8 - (late ? 6 : 0));
      const value = 19.5 - driver * 0.17 + noise * 1.4;
      out.push({ date, value: Math.round(value * 10) / 10, driver });
    }
  }
  return out;
}

export const SERIES: Record<KpiKey, Day[]> = { ed: build('ed'), lab: build('lab'), readmit: build('readmit') };

export function slice(key: KpiKey, windowDays: WindowDays): Day[] {
  return SERIES[key].slice(-windowDays);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);

function pearson(xs: number[], ys: number[]) {
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

export interface Finding {
  def: KpiDef;
  days: Day[];
  start: number;          // mean of the first quarter of the window (min 2 days)
  end: number;            // mean of the last quarter
  changePct: number;
  daysOver: number;       // days above threshold
  correlation: number;    // driver vs KPI
  exception: Day;         // day furthest from the window mean
  changePctWithout: number;
}

export function analyze(key: KpiKey, windowDays: WindowDays): Finding {
  const def = KPIS[key];
  const days = slice(key, windowDays);
  const q = Math.max(2, Math.round(days.length / 4));
  const head = days.slice(0, q).map(d => d.value);
  const tail = days.slice(-q).map(d => d.value);
  const start = mean(head);
  const end = mean(tail);
  const m = mean(days.map(d => d.value));
  const exception = days.reduce((a, d) => (Math.abs(d.value - m) > Math.abs(a.value - m) ? d : a), days[0]);
  const without = days.filter(d => d !== exception);
  const q2 = Math.max(2, Math.round(without.length / 4));
  const start2 = mean(without.slice(0, q2).map(d => d.value));
  const end2 = mean(without.slice(-q2).map(d => d.value));
  return {
    def, days, start, end,
    changePct: ((end - start) / start) * 100,
    daysOver: days.filter(d => d.value > def.threshold).length,
    correlation: pearson(days.map(d => d.driver), days.map(d => d.value)),
    exception,
    changePctWithout: ((end2 - start2) / start2) * 100,
  };
}

export const fmtDate = (d: Date, withYear = false) =>
  d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });

export const fmt = (n: number, decimals: number) => n.toFixed(decimals);

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(0)}%`;
