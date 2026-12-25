import { describe, expect, it } from 'vitest';
import { applyScenario, erlangC, erlangWaitHours, fitModel, hourlyProfile, simulateDay } from './queue';

describe('Erlang C', () => {
  it('matches the textbook value (a = 2, c = 3 → 4/9)', () => {
    expect(erlangC(2, 3)).toBeCloseTo(4 / 9, 10);
    expect(erlangWaitHours(2, 1, 3)).toBeCloseTo(4 / 9, 10); // C / (cμ − λ) = (4/9) / 1
  });
  it('matches a call-centre reference (a = 10, c = 12 → ≈ 0.4494)', () => {
    expect(erlangC(10, 12)).toBeCloseTo(0.4494, 3);
  });
  it('handles the edges', () => {
    expect(erlangC(0, 3)).toBe(0);
    expect(erlangC(3, 3)).toBe(1);
    expect(erlangWaitHours(5, 1, 4)).toBe(Infinity);
  });
});

describe('simulateDay', () => {
  it('builds a backlog when demand exceeds capacity, and clears it afterwards', () => {
    const r = simulateDay([
      { hour: 13, arrivals: 8, staff: 4 },   // capacity 10: fine
      { hour: 14, arrivals: 14, staff: 4 },  // +4 backlog
      { hour: 15, arrivals: 14, staff: 4 },  // +4 more
      { hour: 16, arrivals: 6, staff: 4 },   // clears 4 of 8
    ], 2.5);
    expect(r.hours[1].backlogEnd).toBeCloseTo(4, 10);
    expect(r.hours[2].backlogEnd).toBeCloseTo(8, 10);
    expect(r.hours[3].backlogEnd).toBeCloseTo(4, 10);
    expect(r.overCapacityHours).toBe(2);
    expect(r.peakHour).toBe(15);
    expect(r.hours[2].waitMinutes).toBeGreaterThan(r.hours[1].waitMinutes);
  });
  it('one more staff member during the busy hours cuts the waits', () => {
    const day = [{ hour: 13, arrivals: 8, staff: 4 }, { hour: 14, arrivals: 11, staff: 4 }, { hour: 15, arrivals: 11, staff: 4 }, { hour: 16, arrivals: 7, staff: 4 }];
    const before = simulateDay(day, 2.5);
    const after = simulateDay(applyScenario(day, { staffChange: 1, fromHour: 14, toHour: 16, arrivalsChangePct: 0 }), 2.5);
    expect(after.overCapacityHours).toBe(0);
    expect(after.avgWait).toBeLessThan(before.avgWait / 2);
  });
  it('never gets worse with more staff, or better with more patients', () => {
    const base = [{ hour: 9, arrivals: 6, staff: 3 }, { hour: 10, arrivals: 10, staff: 3 }, { hour: 11, arrivals: 9, staff: 3 }];
    let prev = Infinity;
    for (let extra = 0; extra <= 4; extra++) {
      const w = simulateDay(applyScenario(base, { staffChange: extra, fromHour: 0, toHour: 24, arrivalsChangePct: 0 }), 3).avgWait;
      expect(w).toBeLessThanOrEqual(prev + 1e-9);
      prev = w;
    }
    let last = -1;
    for (let pct = -40; pct <= 60; pct += 10) {
      const w = simulateDay(applyScenario(base, { staffChange: 0, fromHour: 0, toHour: 24, arrivalsChangePct: pct }), 3).avgWait;
      expect(w).toBeGreaterThanOrEqual(last - 1e-9);
      last = w;
    }
  });
});

describe('fitting to data', () => {
  const at = (h: number, d = 0) => new Date(Date.UTC(2025, 0, 1 + d, h)).toISOString();
  const arrivals = [8, 9, 10].flatMap((h) => [0, 1].map((d) => ({ value: h === 9 ? 12 : 8, timestamp: at(h, d) })));
  it('averages by hour of day', () => {
    expect([...hourlyProfile(arrivals)]).toEqual([[8, 8], [9, 12], [10, 8]]);
  });
  it('infers each staff member’s rate from throughput and utilization', () => {
    const treated = [8, 9, 10].map((h) => ({ value: 9, timestamp: at(h) }));
    const util = [8, 9, 10].map((h) => ({ value: 90, timestamp: at(h) })); // percent
    const fit = fitModel({ arrivals, treated, utilization: util, staff: 4 });
    if ('error' in fit) throw new Error(fit.error);
    expect(fit.muSource).toBe('data');
    expect(fit.mu).toBeCloseTo(9 / (4 * 0.9), 10); // 2.5 an hour
    expect(fit.hours.map((h) => h.staff)).toEqual([4, 4, 4]);
  });
  it('falls back to the entered rate, and explains what is missing', () => {
    const fit = fitModel({ arrivals, staff: 4, serviceRateFallback: 3 });
    expect(fit).toMatchObject({ mu: 3, muSource: 'entered' });
    expect(fitModel({ arrivals, staff: 4 })).toMatchObject({ error: expect.stringContaining('patients one staff member clears') });
    expect(fitModel({ arrivals: arrivals.slice(0, 2), staff: 4, serviceRateFallback: 3 })).toMatchObject({ error: expect.stringContaining('3 different hours') });
  });
  it('applies staff changes only inside the window, including overnight windows', () => {
    const day = [22, 23, 0, 1, 2].map((hour) => ({ hour, arrivals: 5, staff: 3 }));
    expect(applyScenario(day, { staffChange: 1, fromHour: 23, toHour: 2, arrivalsChangePct: 10 }).map((h) => [h.hour, h.staff, h.arrivals]))
      .toEqual([[22, 3, 5.5], [23, 4, 5.5], [0, 4, 5.5], [1, 4, 5.5], [2, 3, 5.5]]);
  });
});
