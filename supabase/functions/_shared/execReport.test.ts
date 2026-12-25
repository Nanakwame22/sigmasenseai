import { describe, expect, it } from 'vitest';
import type { DigestData } from './digest';
import { renderExecReport } from './execReport';
import { reportKey } from '../scheduler-tick/send-exec-reports';

const digest = (over: Partial<DigestData> = {}): DigestData => ({
  organization: { id: 'o1', name: 'Texas Heath', timezone: 'UTC' },
  period_days: 30, since: '2026-11-24T08:00:00Z', generated_at: '2026-12-24T08:00:00Z',
  alerts: { new_count: 4, by_severity: {}, open_count: 2, top_open: [] },
  freshness: { metrics_with_data: 6, stale_count: 6, newest_at: '2025-01-09T17:00:00Z' },
  integrations: { set_up: 0, receiving: 0, waiting: [] },
  projects: { active: 2, updated: 0, completed: 0 },
  actions_completed: 0,
  movers: [{ name: 'No-Show Rate (%)', unit: '%', current: 9.1, previous: 10.4, change_pct: -12.5, target: 7.8 }],
  agents: { waiting: 3, waiting_top: [], filed: 9, approved: 4, reports: 1 },
  ...over,
});

describe('renderExecReport', () => {
  it('leads with validated savings, lists unproven ones without money, and covers projects and agents', () => {
    const r = renderExecReport({
      digest: digest(),
      projects: [{ name: 'No-shows', phase: 'control', status: 'active' }, { name: 'ED wait', phase: 'define', status: 'active' }],
      savings: [
        { project: 'ED wait', status: 'not_proven', annualValue: 0, valueToDate: 0 },
        { project: 'No-shows', status: 'validated', annualValue: 62000.4, valueToDate: 14000 },
      ],
    }, 'monthly', 'https://www.sigmasenseai.com');
    expect(r.subject).toBe('Texas Heath monthly report: $62,000/yr validated savings · 2 active projects · 3 decisions waiting');
    expect(r.html.indexOf('No-shows')).toBeLessThan(r.html.indexOf('ED wait')); // proven first
    expect(r.html).toContain('Not proven yet');
    expect(r.text).toContain('- No-shows: Validated, $62,000/yr');
    expect(r.text).toContain('9 new items from the AI agents this month, 4 approved, 3 waiting for a decision.');
    expect(r.text).toContain('6 of 6 metrics have no recent data');
  });
  it('says plainly when there are no value models yet, and escapes names', () => {
    const r = renderExecReport({ digest: digest({ agents: undefined }), projects: [{ name: '<b>Bold</b>', phase: null, status: 'active' }], savings: [] }, 'weekly', 'https://x.test');
    expect(r.subject).toBe('Texas Heath weekly report: no validated savings yet · 1 active project');
    expect(r.html).toContain('No project has a value model yet');
    expect(r.html).toContain('&lt;b&gt;Bold&lt;/b&gt;');
    expect(r.html).not.toContain('<b>Bold</b>');
  });
});

describe('reportKey', () => {
  it('weekly reports are due from Monday 8am, keyed by ISO week', () => {
    expect(reportKey('weekly', { date: '2026-12-21', hour: 7, weekday: 0 })).toBeNull();
    expect(reportKey('weekly', { date: '2026-12-21', hour: 8, weekday: 0 })).toBe('2026-W52');
    expect(reportKey('weekly', { date: '2026-12-24', hour: 3, weekday: 3 })).toBe('2026-W52');
  });
  it('monthly reports are due from 8am on the 1st, keyed by month', () => {
    expect(reportKey('monthly', { date: '2027-01-01', hour: 7, weekday: 4 })).toBeNull();
    expect(reportKey('monthly', { date: '2027-01-01', hour: 9, weekday: 4 })).toBe('2027-01');
    expect(reportKey('monthly', { date: '2026-12-24', hour: 0, weekday: 3 })).toBe('2026-12');
  });
});
