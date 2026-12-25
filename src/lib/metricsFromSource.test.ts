import { describe, expect, it } from 'vitest';
import { guessUnit, humanize, suggestColumns } from './metricsFromSource';

describe('suggestColumns', () => {
  it('finds the date column and the numeric measures in CDC-style rows', () => {
    const rows = [
      { weekendingdate: '2026-12-05T00:00:00.000', jurisdiction: 'TX', pctinptbedsocc: '78.20', totalconfflunewadm: '1850.0' },
      { weekendingdate: '2026-12-12T00:00:00.000', jurisdiction: 'TX', pctinptbedsocc: '79.59', totalconfflunewadm: '2135.0' },
    ];
    const s = suggestColumns(rows);
    expect(s.timestampField).toBe('weekendingdate');
    expect(s.valueFields).toEqual(['pctinptbedsocc', 'totalconfflunewadm']);
    expect(s.columns.find((c) => c.field === 'jurisdiction')!.numericShare).toBe(0);
  });
  it('copes with numbers with commas, missing cells and plain-number columns', () => {
    const rows = [{ Date: '2026-01-01', Visits: '1,204', Notes: 'ok' }, { Date: '2026-01-02', Visits: 980 }, { Date: '2026-01-03', Visits: '' }];
    const s = suggestColumns(rows);
    expect(s.timestampField).toBe('Date');
    expect(s.valueFields).toEqual(['Visits']);
  });
  it('returns no timestamp when nothing looks like a date', () => {
    expect(suggestColumns([{ a: '1', b: '2' }]).timestampField).toBeNull();
  });
});

describe('names and units', () => {
  it('makes readable names from common column styles', () => {
    expect(humanize('avg_wait_time')).toBe('Avg wait time');
    expect(humanize('icuBedsOccupied')).toBe('ICU beds occupied');
    expect(humanize('pctinptbedsocc')).toBe('Pctinptbedsocc');
  });
  it('guesses units from names', () => {
    expect(guessUnit('pctinptbedsocc')).toBe('%');
    expect(guessUnit('avg_wait_minutes')).toBe('min');
    expect(guessUnit('totalconfflunewadm')).toBe('patients');
    expect(guessUnit('score')).toBe('');
    expect(guessUnit('numinptbedsocc')).toBe('beds'); // not "min" from "nu-min-pt"
    expect(guessUnit('numicubeds')).toBe('beds');
    expect(guessUnit('wait_mins')).toBe('min');
    expect(guessUnit('no_show_rate')).toBe('%');
  });
});
