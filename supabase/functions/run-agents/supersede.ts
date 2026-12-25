// Retiring outdated notices.
//
// Some notices describe the current state of things ("6 metrics stopped
// reporting", a project's next steps, an overdue reminder). When an agent
// runs again, a state notice it no longer files has either been replaced by
// a newer version (new numbers, new week, new phase) or no longer applies
// (the problem is fixed). Either way it is marked 'superseded' so the inbox,
// the navigation count and the summaries show only what is current.
// Proposals and one-off notices (reports, "it worked") are left alone.

/** dedupe_key prefixes of notices that describe current state. */
export const STATE_PREFIXES = [
  'steward-silent', 'steward-empty', 'steward-units',
  'copilot-next', 'copilot-closure',
  'overdue', 'overdue-summary', 'unlinked',
  'early-trend', 'early-shift', 'early-spc',
  'sustain-gaps', 'sustain-stale', 'sustain-plan-data',
  'triage-stale', 'triage-glitch', 'triage-dup', 'triage-together',
];

export function isStateKey(key: string): boolean {
  return STATE_PREFIXES.some((p) => key.startsWith(`${p}:`));
}

export interface WaitingNotice { id: string; kind: string; dedupe_key: string }

/** The waiting notices a run has made outdated: state notices it didn't file again. */
export function outdatedNotices(waiting: WaitingNotice[], currentKeys: Set<string>): string[] {
  return waiting
    .filter((n) => n.kind === 'notice' && isStateKey(n.dedupe_key) && !currentKeys.has(n.dedupe_key))
    .map((n) => n.id);
}
