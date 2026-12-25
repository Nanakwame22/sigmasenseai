// Delegated analyst: scheduling and wording for briefs, the questions members
// hand to the AI analyst. Kept apart from index.ts (which starts the server)
// so tests can load it.

export const CADENCES = ['once', 'daily', 'weekly', 'monthly'] as const;
export type Cadence = typeof CADENCES[number];

/** Most briefs run per scheduler call, to keep each call short and cheap. */
export const BRIEFS_PER_RUN = 3;

/** When a brief should next run after running at `from`; null for one-off briefs. */
export function nextRunAt(cadence: string, from: Date): Date | null {
  const d = new Date(from.getTime());
  switch (cadence) {
    case 'daily': d.setUTCDate(d.getUTCDate() + 1); return d;
    case 'weekly': d.setUTCDate(d.getUTCDate() + 7); return d;
    case 'monthly': {
      // Same day next month, or the last day when the month is shorter.
      const day = d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last));
      return d;
    }
    default: return null;
  }
}

const PERIOD: Record<string, string> = { daily: 'day', weekly: 'week', monthly: 'month' };

/** The question as the analyst receives it. */
export function briefPrompt(question: string, cadence: string, lastRunAt: string | null): string {
  const since = cadence !== 'once' && lastRunAt
    ? ` This is a ${cadence} brief; the last report was on ${lastRunAt.slice(0, 10)}, so focus on what changed since then.`
    : cadence !== 'once' ? ` This is a ${cadence} brief, so cover the latest ${PERIOD[cadence] ?? 'period'}.` : '';
  return `A member of the team handed you this question to work on while they get on with other things.${since}

Question: ${question.trim()}

Work through it with the tools: look up every number you state. Then write a short report for them:
- First line: the answer in one or two sentences.
- Then the evidence: the figures and dates that support it.
- Then what to watch or do next, if anything.
If the data is stale, missing or can't answer the question, say so plainly in the first line rather than guessing.`;
}

/** Inbox title for a report. */
export function reportTitle(question: string): string {
  const q = question.trim().replace(/\s+/g, ' ');
  return `Analyst report: ${q.length > 110 ? `${q.slice(0, 107)}…` : q}`;
}

/** Description field limit in the inbox; longer reports are cut at a paragraph. */
export const REPORT_MAX = 6000;
export function clipReport(text: string): string {
  const t = text.trim();
  if (t.length <= REPORT_MAX) return t;
  const cut = t.lastIndexOf('\n', REPORT_MAX - 40);
  return `${t.slice(0, cut > REPORT_MAX / 2 ? cut : REPORT_MAX - 40).trim()}\n\n(Report shortened.)`;
}
