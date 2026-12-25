// Alert triage agent: sorts open alerts before anyone has to.
//
//   1. Stale: the alert's metric has had no readings for two weeks (or the
//      alert has no metric and is a month old), so the condition can't be
//      confirmed with current data -> propose dismissing them, one proposal
//      per metric.
//   2. Data glitch: the reading behind the alert was a lone spike that went
//      straight back to normal, or many readings share one timestamp ->
//      propose dismissing it as bad data.
//   3. Duplicates: several open alerts on the same metric -> propose keeping
//      the most serious (then newest) and dismissing the rest.
//   4. One issue, several metrics: alerts on different metrics raised within
//      a day of each other -> a notice grouping them, so they are looked at
//      together.
//
// An alert lands in at most one of 1-3 (checked in that order). Pure: takes
// rows, returns findings. No AI model is involved.
import type { Finding } from './followThrough.ts';

export interface AlertRow {
  id: string;
  metric_id: string | null;
  severity: string;
  title: string | null;
  status: string | null;
  created_at: string;
}

export interface TriageMetric {
  id: string;
  name: string;
  /** Newest reading for the metric, if any. */
  latest_at: string | null;
}

export interface TimedReading {
  value: number;
  timestamp: string;
}


const DAY = 86_400_000;
const CLOSED = ['resolved', 'dismissed'];
const RANK: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
/** No readings for this long means the alert can't be confirmed. */
export const STALE_DAYS = 14;
const UNLINKED_STALE_DAYS = 30;
const GLITCH_WINDOW_DAYS = 3;
const GLITCH_Z = 5;
/** Readings within this many robust deviations count as normal. */
const NORMAL_Z = 3.5;
const SAME_TIMESTAMP_LIMIT = 3;
const TOGETHER_HOURS = 24;

const short = (id: string) => id.slice(0, 8);
const day = (iso: string) => iso.slice(0, 10);
const label = (a: AlertRow) => a.title?.trim() || 'Untitled alert';
const ageDays = (iso: string, now: number) => Math.floor((now - Date.parse(iso)) / DAY);

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Why the readings around an alert look like bad data, or null. */
export function glitchReason(readings: TimedReading[], alertAt: number): string | null {
  const win = readings
    .filter((r) => Math.abs(Date.parse(r.timestamp) - alertAt) <= GLITCH_WINDOW_DAYS * DAY && Number.isFinite(Number(r.value)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const sameStamp = new Map<string, number>();
  for (const r of win) sameStamp.set(r.timestamp, (sameStamp.get(r.timestamp) ?? 0) + 1);
  const worst = Math.max(0, ...sameStamp.values());
  if (worst >= SAME_TIMESTAMP_LIMIT) return `${worst} readings around the alert share the exact same timestamp, which usually means a duplicated import.`;

  if (win.length < 7) return null;
  const values = win.map((r) => Number(r.value));
  const med = median(values);
  const mad = median(values.map((v) => Math.abs(v - med))) * 1.4826;
  if (mad <= 0) return null;
  const z = values.map((v) => (v - med) / mad);
  const peak = z.reduce((best, v, i) => (Math.abs(v) > Math.abs(z[best]) ? i : best), 0);
  if (Math.abs(z[peak]) < GLITCH_Z) return null;
  const neighbours = [z[peak - 1], z[peak + 1]].filter((v) => v !== undefined);
  const after = z.slice(peak + 1);
  const lone = neighbours.length > 0 && neighbours.every((v) => Math.abs(v) < NORMAL_Z);
  const recovered = after.length >= 2 && after.slice(0, 3).every((v) => Math.abs(v) < NORMAL_Z);
  if (!lone || !recovered) return null;
  const v = values[peak];
  return `A single reading of ${Number.isInteger(v) ? v : v.toFixed(2)} on ${day(win[peak].timestamp)} was far from the readings around it (typical ${Number.isInteger(med) ? med : med.toFixed(2)}), and the next readings were back to normal.`;
}

export function triageAlerts(
  alerts: AlertRow[],
  metrics: Map<string, TriageMetric>,
  readings: Map<string, TimedReading[]>,
  now: number,
): Finding[] {
  const open = alerts.filter((a) => !CLOSED.includes(a.status ?? 'new'));
  const findings: Finding[] = [];
  const handled = new Set<string>();

  // 1. Stale: one proposal per metric (and one for alerts with no metric).
  const staleGroups = new Map<string, { why: string; alerts: AlertRow[] }>();
  for (const a of open) {
    const age = ageDays(a.created_at, now);
    const m = a.metric_id ? metrics.get(a.metric_id) : undefined;
    let why: string | null = null;
    if (!a.metric_id) {
      if (age >= UNLINKED_STALE_DAYS) why = 'not linked to a metric';
    } else if (m && age >= STALE_DAYS) {
      const quiet = m.latest_at ? ageDays(m.latest_at, now) : null;
      if (quiet === null) why = `${m.name} has no readings at all, so the condition can't be confirmed.`;
      else if (quiet >= STALE_DAYS) why = `${m.name} has had no readings since ${day(m.latest_at!)}, so the condition can't be confirmed with current data.`;
    }
    if (!why) continue;
    handled.add(a.id);
    const key = a.metric_id ?? 'unlinked';
    const g = staleGroups.get(key) ?? { why, alerts: [] };
    g.alerts.push(a);
    staleGroups.set(key, g);
  }
  for (const [key, g] of staleGroups) {
    const unlinked = key === 'unlinked';
    const n = g.alerts.length;
    const oldest = g.alerts.reduce((o, a) => (a.created_at < o ? a.created_at : o), g.alerts[0].created_at);
    const why = unlinked
      ? `${n === 1 ? "It isn't" : "They aren't"} linked to a metric and ${n === 1 ? 'was' : 'were'} raised ${ageDays(oldest, now)} days ago or more, so ${n === 1 ? 'it' : 'they'} can't be checked against current data.`
      : g.why;
    const name = unlinked ? 'alerts with no metric' : metrics.get(key)?.name ?? 'a metric';
    findings.push({
      kind: 'dismiss_alerts',
      title: (n === 1 ? `Dismiss stale alert: ${label(g.alerts[0])}` : `Dismiss ${n} stale alerts on ${name}`).slice(0, 160),
      description: (n === 1
        ? `Raised ${day(g.alerts[0].created_at)} (${g.alerts[0].severity}). ${why}`
        : `${why}\n` + g.alerts.map((a) => `• ${label(a)} (${a.severity}, ${day(a.created_at)})`).join('\n')),
      rationale: 'Dismissing clears these from the active list. If the data comes back and the problem is still there, a new alert will be raised.',
      priority: 'low',
      dedupe_key: `triage-stale:${key === 'unlinked' ? 'unlinked' : short(key)}:${g.alerts.map((a) => short(a.id)).sort().join(',')}`,
      subject_id: g.alerts[0].id,
      subject_table: 'alerts',
      payload: { alert_ids: g.alerts.map((a) => a.id), reason: `Dismissed as stale by the triage agent: ${why}` },
    });
  }

  // 2. Data glitch.
  for (const a of open) {
    if (handled.has(a.id) || !a.metric_id) continue;
    const why = glitchReason(readings.get(a.metric_id) ?? [], Date.parse(a.created_at));
    if (!why) continue;
    handled.add(a.id);
    const name = metrics.get(a.metric_id)?.name ?? 'the metric';
    findings.push({
      kind: 'dismiss_alerts',
      title: `Likely bad data: ${label(a)}`.slice(0, 160),
      description: `Alert on ${name}, raised ${day(a.created_at)}. ${why}`,
      rationale: 'This looks like a data problem rather than a real change. Check the source system before dismissing.',
      priority: 'medium',
      dedupe_key: `triage-glitch:${a.id}`,
      subject_id: a.id,
      subject_table: 'alerts',
      payload: { alert_ids: [a.id], reason: `Dismissed as a likely data error by the triage agent: ${why}` },
    });
  }

  // 3. Duplicates on one metric.
  const byMetric = new Map<string, AlertRow[]>();
  for (const a of open) {
    if (handled.has(a.id) || !a.metric_id) continue;
    byMetric.set(a.metric_id, [...(byMetric.get(a.metric_id) ?? []), a]);
  }
  for (const [metricId, group] of byMetric) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((x, y) => (RANK[y.severity] ?? 0) - (RANK[x.severity] ?? 0) || Date.parse(y.created_at) - Date.parse(x.created_at));
    const [keep, ...rest] = sorted;
    rest.forEach((a) => handled.add(a.id));
    const name = metrics.get(metricId)?.name ?? 'the same metric';
    findings.push({
      kind: 'dismiss_alerts',
      title: `${group.length} open alerts on ${name}: keep one`.slice(0, 160),
      description: `Keep "${label(keep)}" (${keep.severity}, ${day(keep.created_at)}) and dismiss:\n`
        + rest.map((a) => `• ${label(a)} (${a.severity}, ${day(a.created_at)})`).join('\n'),
      rationale: 'These alerts are about the same metric, so they are very likely one problem. Keeping the most serious one avoids working it several times.',
      priority: RANK[keep.severity] >= 3 ? 'medium' : 'low',
      dedupe_key: `triage-dup:${short(keep.id)}:${rest.map((a) => short(a.id)).sort().join(',')}`,
      subject_id: keep.id,
      subject_table: 'alerts',
      payload: { alert_ids: rest.map((a) => a.id), keep_alert_id: keep.id, reason: `Dismissed as a duplicate of "${label(keep)}" by the triage agent.` },
    });
  }

  // 4. Several metrics alerting together.
  const live = open.filter((a) => a.metric_id && !handled.has(a.id)).sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at));
  let i = 0;
  while (i < live.length) {
    const start = Date.parse(live[i].created_at);
    let j = i;
    while (j + 1 < live.length && Date.parse(live[j + 1].created_at) - start <= TOGETHER_HOURS * 3_600_000) j++;
    const cluster = live.slice(i, j + 1);
    const metricIds = [...new Set(cluster.map((a) => a.metric_id!))];
    if (metricIds.length >= 2) {
      const names = metricIds.map((id) => metrics.get(id)?.name ?? 'a metric');
      const lead = [...cluster].sort((x, y) => (RANK[y.severity] ?? 0) - (RANK[x.severity] ?? 0))[0];
      findings.push({
        kind: 'notice',
        title: `${cluster.length} alerts on ${metricIds.length} metrics within a day: possibly one issue`.slice(0, 160),
        description: `Between ${day(cluster[0].created_at)} and ${day(cluster[cluster.length - 1].created_at)}: ${names.join(', ')}.\n`
          + cluster.map((a) => `• ${label(a)} (${a.severity})`).join('\n'),
        rationale: `Look at these together. Start with "${label(lead)}"; investigating it may explain the others.`,
        priority: RANK[lead.severity] >= 3 ? 'high' : 'medium',
        dedupe_key: `triage-together:${cluster.map((a) => short(a.id)).sort().join(',')}`,
        subject_id: lead.id,
        subject_table: 'alerts',
        payload: { alert_ids: cluster.map((a) => a.id), lead_alert_id: lead.id, metric_ids: metricIds },
      });
    }
    i = j + 1;
  }

  return findings;
}
