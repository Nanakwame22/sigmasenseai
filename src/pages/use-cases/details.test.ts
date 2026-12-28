import { describe, expect, it } from 'vitest';
import { SCENARIOS } from './scenarios';
import { DETAILS, afterReadings } from './details';
import { TOOL_INFO } from './visuals';

describe('use case details', () => {
  it('has a write-up for every scenario and no strays', () => {
    expect(Object.keys(DETAILS).sort()).toEqual(SCENARIOS.map((s) => s.id).sort());
  });

  for (const s of SCENARIOS) {
    const d = DETAILS[s.id];
    const m = s.metric;
    const last = m.values[m.values.length - 1];

    it(`${s.id}: the write-up is complete`, () => {
      expect(d.affects.length).toBeGreaterThanOrEqual(3);
      expect(d.impact).toHaveLength(3);
      expect(d.actions).toHaveLength(4);
      expect(d.result.wins).toHaveLength(3);
      expect(d.context.length).toBeGreaterThan(60);
      expect(d.whyMissed.length).toBeGreaterThan(60);
    });

    it(`${s.id}: causes add up to 100%, largest first, "Other" last`, () => {
      expect(d.causes.reduce((n, c) => n + c.share, 0)).toBe(100);
      const named = d.causes.filter((c) => c.name !== 'Other').map((c) => c.share);
      expect(named).toEqual([...named].sort((a, b) => b - a));
      const other = d.causes.findIndex((c) => c.name === 'Other');
      if (other !== -1) expect(other).toBe(d.causes.length - 1);
    });

    it(`${s.id}: the result is an improvement and stays clear of the limit`, () => {
      const better = m.limitSide === 'upper' ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
      expect(better(d.result.value, last)).toBe(true);
      for (const v of afterReadings(last, d.result.value).slice(1)) expect(better(v, m.limit)).toBe(true);
    });

    it(`${s.id}: every page or agent it names has an icon and description`, () => {
      for (const w of s.steps.flatMap((st) => st.where)) expect(TOOL_INFO[w], w).toBeDefined();
    });
  }
});
