import { describe, expect, it } from 'vitest';
import { renderDigest, type DigestData } from './digest';

const base = (over: Partial<DigestData> = {}): DigestData => ({
  organization: { id: 'o1', name: 'Texas Heath', timezone: 'UTC' },
  period_days: 7, since: '2026-12-17T08:00:00Z', generated_at: '2026-12-24T08:00:00Z',
  alerts: { new_count: 0, by_severity: {}, open_count: 0, top_open: [] },
  freshness: { metrics_with_data: 0, stale_count: 0, newest_at: null },
  integrations: { set_up: 0, receiving: 0, waiting: [] },
  projects: { active: 2, updated: 0, completed: 0 },
  actions_completed: 0, movers: [],
  ...over,
});

describe('renderDigest agents section', () => {
  it('leads the subject with what is waiting and lists it', () => {
    const r = renderDigest(base({ agents: {
      waiting: 3, filed: 5, approved: 2, reports: 1,
      waiting_top: [{ title: 'Reopen "Add triage nurse"', priority: 'high', agent: 'follow_through', kind: 'reopen_action_item' }],
    } }), 'weekly', 'https://www.sigmasenseai.com');
    expect(r.subject).toBe('Texas Heath weekly summary: 3 waiting on you · no new alerts');
    expect(r.html).toContain('Waiting on you (3)');
    expect(r.html).toContain('Reopen &quot;Add triage nurse&quot;');
    expect(r.html).toContain('Follow-through');
    expect(r.html).toContain('https://www.sigmasenseai.com/dashboard/agents');
    expect(r.text).toContain('5 new items from the agents this week, 2 approved, 1 analyst report.');
  });
  it('leaves the section out when the agents were quiet, and works without agent data', () => {
    const quiet = renderDigest(base({ agents: { waiting: 0, filed: 0, approved: 0, reports: 0, waiting_top: [] } }), 'daily', 'https://x.test');
    expect(quiet.html).not.toContain('Waiting on you');
    expect(quiet.subject).toBe('Texas Heath daily summary: no new alerts');
    expect(renderDigest(base(), 'daily', 'https://x.test').html).not.toContain('AI agents');
  });
});
