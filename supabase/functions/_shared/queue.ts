// What-if staffing simulator: how waits respond to staff and demand.
//
// Each hour is an M/M/c queue (Erlang C): patients arrive at rate λ, each of
// c staff clears μ patients an hour. When an hour's demand exceeds capacity
// (λ ≥ cμ) the extra patients are carried into the next hour as a backlog
// (a fluid approximation), so a short-staffed afternoon shows up in the
// evening's waits too. Arrival and service rates come from the workspace's
// own data where possible; the model's waits are compared with observed
// waits when there is a wait-time metric.
//
// Within one hour a busy queue never reaches its long-run steady state, so
// the steady-state wait is capped at the hour (HORIZON_MIN); an over-capacity
// hour waits that long plus its share of the backlog. This keeps the model
// monotonic: more staff never means longer waits.

export interface HourInput {
  hour: number;          // 0–23
  arrivals: number;      // λ: patients per hour
  staff: number;         // c
}

export interface HourResult extends HourInput {
  capacity: number;      // cμ
  utilization: number;   // λ / cμ, uncapped (≥ 1 means over capacity)
  probWait: number;      // Erlang C (1 when over capacity)
  backlogStart: number;  // patients waiting from earlier hours
  backlogEnd: number;
  waitMinutes: number;   // average wait in queue for patients arriving this hour
}

export interface DayResult {
  hours: HourResult[];
  avgWait: number;       // arrival-weighted average wait (minutes)
  peakWait: number;
  peakHour: number | null;
  overCapacityHours: number;
  endBacklog: number;
}

/** Erlang C: probability an arrival has to wait, for offered load a = λ/μ and c servers. */
export function erlangC(a: number, c: number): number {
  if (c <= 0) return 1;
  if (a <= 0) return 0;
  if (a >= c) return 1;
  // Erlang B by recursion (stable for large c), then convert to C.
  let b = 1;
  for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
  const rho = a / c;
  return b / (1 - rho + rho * b);
}

/** Average wait in queue (hours) for a stable M/M/c queue. */
export function erlangWaitHours(lambda: number, mu: number, c: number): number {
  if (lambda <= 0) return 0;
  if (lambda >= c * mu) return Infinity;
  return erlangC(lambda / mu, c) / (c * mu - lambda);
}

export const HORIZON_MIN = 60;

/** Simulates a day hour by hour, carrying any backlog forward. */
export function simulateDay(hours: HourInput[], mu: number): DayResult {
  let backlog = 0;
  const out: HourResult[] = [];
  for (const h of hours) {
    const capacity = Math.max(0, h.staff) * mu;
    const utilization = capacity > 0 ? h.arrivals / capacity : Infinity;
    const backlogStart = backlog;
    let probWait: number, waitHours: number;
    if (capacity > 0 && h.arrivals < capacity) {
      probWait = erlangC(h.arrivals / mu, Math.round(h.staff));
      // Stable hour: steady-state queue wait, plus clearing any carried-over
      // backlog with the spare capacity.
      const spare = capacity - h.arrivals;
      const clear = Math.min(backlog, spare);
      backlog -= clear;
      waitHours = Math.min(erlangWaitHours(h.arrivals, mu, Math.round(h.staff)), HORIZON_MIN / 60) + (backlogStart > 0 ? (backlogStart / 2) / capacity : 0);
    } else {
      probWait = 1;
      const growth = h.arrivals - capacity;
      backlog += growth;
      // Saturated: the hour's full queueing delay, plus waiting behind the
      // average backlog this hour.
      waitHours = capacity > 0 ? HORIZON_MIN / 60 + ((backlogStart + backlog) / 2) / capacity : 24;
    }
    out.push({ ...h, capacity, utilization, probWait, backlogStart, backlogEnd: backlog, waitMinutes: Math.min(waitHours * 60, 24 * 60) });
  }
  const totalArrivals = out.reduce((s, h) => s + h.arrivals, 0);
  const avgWait = totalArrivals > 0 ? out.reduce((s, h) => s + h.waitMinutes * h.arrivals, 0) / totalArrivals : 0;
  const peak = out.reduce<HourResult | null>((best, h) => (!best || h.waitMinutes > best.waitMinutes ? h : best), null);
  return {
    hours: out,
    avgWait,
    peakWait: peak?.waitMinutes ?? 0,
    peakHour: peak && peak.waitMinutes > 0 ? peak.hour : null,
    overCapacityHours: out.filter((h) => h.utilization >= 1).length,
    endBacklog: backlog,
  };
}

// ── Fitting to the workspace's data ────────────────────────────────────────

type Reading = { value: number; timestamp: string };

/** Average value per hour of day (0–23), only hours with data. */
export function hourlyProfile(readings: Reading[]): Map<number, number> {
  const acc = new Map<number, { s: number; n: number }>();
  for (const r of readings) {
    const t = Date.parse(r.timestamp), v = Number(r.value);
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    const h = new Date(t).getUTCHours();
    const e = acc.get(h) ?? { s: 0, n: 0 };
    e.s += v; e.n++;
    acc.set(h, e);
  }
  return new Map([...acc].sort((a, b) => a[0] - b[0]).map(([h, e]) => [h, e.s / e.n]));
}

export interface FitInput {
  arrivals: Reading[];
  /** Patients treated per hour (optional). */
  treated?: Reading[];
  /** Staff utilization in % or 0–1 (optional). */
  utilization?: Reading[];
  /** Staff on duty, the same every hour, or per hour of day. */
  staff: number | Map<number, number>;
  /** Patients one staff member clears per hour, when the data can't tell. */
  serviceRateFallback?: number;
}

export interface FitResult {
  hours: HourInput[];
  mu: number;
  /** Where μ came from. */
  muSource: 'data' | 'entered';
  muNote: string;
}

/**
 * Builds the baseline day from the data. μ (patients per staff per hour) is
 * inferred as throughput / (staff × utilization) averaged over hours with
 * both measured; otherwise the entered fallback is used.
 */
export function fitModel(input: FitInput): FitResult | { error: string } {
  const arr = hourlyProfile(input.arrivals);
  if (arr.size < 3) return { error: 'The arrivals metric needs readings in at least 3 different hours of the day.' };
  const staffAt = (h: number) => (typeof input.staff === 'number' ? input.staff : input.staff.get(h) ?? 0);
  const hours = [...arr].map(([hour, arrivals]) => ({ hour, arrivals, staff: staffAt(hour) }));

  if (input.treated?.length && input.utilization?.length) {
    const tp = hourlyProfile(input.treated), up = hourlyProfile(input.utilization);
    const rates: number[] = [];
    for (const { hour, staff } of hours) {
      const t = tp.get(hour), u0 = up.get(hour);
      if (t === undefined || u0 === undefined || staff <= 0) continue;
      const u = u0 > 1.5 ? u0 / 100 : u0; // % or fraction
      if (u > 0.05) rates.push(t / (staff * u));
    }
    if (rates.length >= 3) {
      const mu = rates.reduce((a, b) => a + b, 0) / rates.length;
      return { hours, mu, muSource: 'data', muNote: `Each staff member clears about ${mu.toFixed(1)} patients an hour, from treated patients ÷ (staff × utilization) across ${rates.length} hours.` };
    }
  }
  const mu = input.serviceRateFallback ?? 0;
  if (!(mu > 0)) return { error: 'Enter how many patients one staff member clears per hour, or choose throughput and utilization metrics so it can be worked out.' };
  return { hours, mu, muSource: 'entered', muNote: `Using the entered rate of ${mu} patients per staff member per hour.` };
}

export interface Scenario {
  /** Extra staff (can be negative) in hours [fromHour, toHour). */
  staffChange: number;
  fromHour: number;
  toHour: number;
  /** % change in arrivals across the day. */
  arrivalsChangePct: number;
}

export function applyScenario(hours: HourInput[], s: Scenario): HourInput[] {
  const inWindow = (h: number) => (s.fromHour <= s.toHour ? h >= s.fromHour && h < s.toHour : h >= s.fromHour || h < s.toHour);
  return hours.map((h) => ({
    ...h,
    staff: Math.max(0, h.staff + (inWindow(h.hour) ? s.staffChange : 0)),
    arrivals: Math.max(0, h.arrivals * (1 + s.arrivalsChangePct / 100)),
  }));
}
