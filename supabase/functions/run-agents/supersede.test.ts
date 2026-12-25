import { describe, expect, it } from 'vitest';
import { isStateKey, outdatedNotices } from './supersede';

describe('outdatedNotices', () => {
  const waiting = [
    { id: 'old-silent', kind: 'notice', dedupe_key: 'steward-silent:e9b0cf28' },          // 7 metrics stopped (replaced)
    { id: 'new-silent', kind: 'notice', dedupe_key: 'steward-silent:be0d0220' },          // 6 metrics stopped (current)
    { id: 'units', kind: 'notice', dedupe_key: 'steward-units:23bc6ddf' },                // fixed since
    { id: 'old-next', kind: 'notice', dedupe_key: 'copilot-next:p1:analyze:71c75be8' },
    { id: 'new-next', kind: 'notice', dedupe_key: 'copilot-next:p1:analyze:173b44d3' },
    { id: 'last-week', kind: 'notice', dedupe_key: 'overdue:i1:2026-W51' },
    { id: 'report', kind: 'notice', dedupe_key: 'analyst:b1:2026-12-25T11:25:38Z' },      // one-off: keep
    { id: 'worked', kind: 'notice', dedupe_key: 'effect:i9:2026-11-01' },                  // one-off: keep
    { id: 'proposal', kind: 'advance_project_phase', dedupe_key: 'copilot-advance:p1:define' }, // proposals: keep
  ];
  const current = new Set(['steward-silent:be0d0220', 'copilot-next:p1:analyze:173b44d3', 'overdue:i1:2026-W52']);

  it('retires replaced and resolved state notices, and nothing else', () => {
    expect(outdatedNotices(waiting, current).sort()).toEqual(['last-week', 'old-next', 'old-silent', 'units']);
  });
  it('keeps everything when the run filed them all again', () => {
    const all = new Set(waiting.map((w) => w.dedupe_key));
    expect(outdatedNotices(waiting, all)).toEqual([]);
  });
  it('recognises state keys by prefix only', () => {
    expect(isStateKey('overdue-summary:2026-W52')).toBe(true);
    expect(isStateKey('overdue:i1:2026-W52')).toBe(true);
    expect(isStateKey('overdueish:x')).toBe(false);
    expect(isStateKey('steward-cpi:los:m1')).toBe(false);
  });
});
