import { describe, expect, it } from 'vitest';
import { REPORT_MAX, briefPrompt, clipReport, nextRunAt, reportTitle } from './analyst';

describe('nextRunAt', () => {
  const from = new Date('2026-01-31T09:00:00Z');
  it('schedules repeat briefs and ends one-off briefs', () => {
    expect(nextRunAt('daily', from)?.toISOString()).toBe('2026-02-01T09:00:00.000Z');
    expect(nextRunAt('weekly', from)?.toISOString()).toBe('2026-02-07T09:00:00.000Z');
    expect(nextRunAt('once', from)).toBeNull();
    expect(nextRunAt('nonsense', from)).toBeNull();
  });
  it('keeps monthly briefs on the same day, or the month’s last day', () => {
    expect(nextRunAt('monthly', from)?.toISOString()).toBe('2026-02-28T09:00:00.000Z');
    expect(nextRunAt('monthly', new Date('2026-03-15T09:00:00Z'))?.toISOString()).toBe('2026-04-15T09:00:00.000Z');
    expect(nextRunAt('monthly', new Date('2026-12-10T09:00:00Z'))?.toISOString()).toBe('2027-01-10T09:00:00.000Z');
  });
});

describe('wording', () => {
  it('frames repeat briefs around what changed since the last report', () => {
    expect(briefPrompt('How is ED flow?', 'weekly', '2026-12-17T09:00:00Z')).toContain('last report was on 2026-12-17');
    expect(briefPrompt('How is ED flow?', 'weekly', null)).toContain('cover the latest week');
    expect(briefPrompt('Why did LOS rise?', 'once', null)).not.toContain('brief;');
  });
  it('makes short titles and clips long reports at a paragraph', () => {
    expect(reportTitle('  Why   did LOS rise? ')).toBe('Analyst report: Why did LOS rise?');
    expect(reportTitle('x'.repeat(200)).length).toBeLessThan(130);
    const long = Array.from({ length: 200 }, (_, i) => `Paragraph ${i} ${'y'.repeat(40)}`).join('\n');
    const clipped = clipReport(long);
    expect(clipped.length).toBeLessThanOrEqual(REPORT_MAX);
    expect(clipped.endsWith('(Report shortened.)')).toBe(true);
    expect(clipReport('short')).toBe('short');
  });
});
