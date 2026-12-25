// Executive report: the weekly or monthly email for leaders. Leads with
// money that the data has proven (validated savings), then projects, what
// the agents need decided, alerts and the biggest metric changes. Every
// figure comes from the workspace's own data; nothing is estimated.
import type { DigestData } from './digest.ts';

export type ReportFrequency = 'weekly' | 'monthly';

export interface ReportProject { name: string; phase: string | null; status: string | null }
export interface ReportSaving { project: string; status: string; annualValue: number; valueToDate: number; evidence?: string }

export interface ExecReportData {
  digest: DigestData;
  projects: ReportProject[];
  savings: ReportSaving[];
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const num = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const STATUS_LABEL: Record<string, string> = {
  validated: 'Validated', not_proven: 'Not proven yet', reversed: 'Got worse', pending: 'Waiting for data', unknown_direction: 'Needs a direction',
};

function fmtDate(iso: string, tz: string, withYear = false) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) }).format(new Date(iso));
  } catch {
    return new Date(iso).toDateString();
  }
}

export function renderExecReport(data: ExecReportData, frequency: ReportFrequency, siteUrl: string) {
  const d = data.digest;
  const tz = d.organization.timezone || 'UTC';
  const app = siteUrl.replace(/\/$/, '');
  const label = frequency === 'weekly' ? 'Weekly executive report' : 'Monthly executive report';
  const range = `${fmtDate(d.since, tz)} – ${fmtDate(d.generated_at, tz, true)}`;
  const validated = data.savings.filter((s) => s.status === 'validated');
  const annual = validated.reduce((s, v) => s + v.annualValue, 0);
  const toDate = validated.reduce((s, v) => s + v.valueToDate, 0);
  const active = data.projects.filter((p) => p.status === 'active');
  const waiting = d.agents?.waiting ?? 0;

  const subject = `${d.organization.name} ${frequency} report: ` + [
    validated.length ? `${money(annual)}/yr validated savings` : 'no validated savings yet',
    `${active.length} active project${active.length === 1 ? '' : 's'}`,
    waiting ? `${waiting} decision${waiting === 1 ? '' : 's'} waiting` : null,
  ].filter(Boolean).join(' · ');

  const text: string[] = [`${d.organization.name} — ${label} (${range})`, ''];
  const sections: string[] = [];
  const section = (title: string, body: string) =>
    `<tr><td style="padding:12px 24px"><div style="font-size:13px;font-weight:700;color:#0b1f29;margin-bottom:8px">${esc(title)}</div>${body}</td></tr>`;
  const row = (left: string, right = '') =>
    `<tr><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;color:#0f172a">${left}</td><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;text-align:right;white-space:nowrap;color:#334155">${right}</td></tr>`;
  const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;

  // Headline numbers.
  const kpis: Array<[string, string]> = [
    ['Validated savings / yr', validated.length ? money(annual) : '—'],
    ['Earned so far', validated.length ? money(toDate) : '—'],
    ['Active projects', String(active.length)],
    ['Decisions waiting', String(waiting)],
  ];
  sections.push(`<tr><td style="padding:0 24px 8px">${table(`<tr>${kpis.map(([k, v]) =>
    `<td width="25%" style="padding:4px"><div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#0b1f29">${esc(v)}</div><div style="font-size:12px;color:#64748b;margin-top:2px">${esc(k)}</div></div></td>`).join('')}</tr>`)}</td></tr>`);
  text.push(...kpis.map(([k, v]) => `${k}: ${v}`), '');

  // Savings, proven first.
  if (data.savings.length) {
    const ordered = [...data.savings].sort((a, b) => (b.status === 'validated' ? 1 : 0) - (a.status === 'validated' ? 1 : 0) || b.annualValue - a.annualValue);
    sections.push(section('Savings checked against the data', table(ordered.map((s) => row(
      `${esc(s.project)} <span style="color:#64748b">· ${esc(STATUS_LABEL[s.status] ?? s.status)}</span>`,
      s.status === 'validated' ? `<strong>${money(s.annualValue)}</strong>/yr` : '—',
    )).join('')) + `<p style="margin:10px 0 0;font-size:12px;color:#64748b">Savings count only when a before/after test shows the metric really improved, using the cautious end of the range.</p>`));
    text.push('SAVINGS', ...ordered.map((s) => `- ${s.project}: ${STATUS_LABEL[s.status] ?? s.status}${s.status === 'validated' ? `, ${money(s.annualValue)}/yr` : ''}`), '');
  } else {
    sections.push(section('Savings', `<p style="margin:0;font-size:14px;color:#475569">No project has a value model yet, so no savings are reported. <a href="${app}/dashboard/aim" style="color:#0f766e">Set one up in AIM → Impact</a>.</p>`));
    text.push('SAVINGS: no value models yet.', '');
  }

  // Projects.
  if (data.projects.length) {
    const shown = data.projects.slice(0, 8);
    sections.push(section('Improvement projects', table(shown.map((p) => row(esc(p.name), esc([p.status, p.phase && `${p.phase} phase`].filter(Boolean).join(' · ')))).join('')) +
      (data.projects.length > shown.length ? `<p style="margin:8px 0 0;font-size:13px;color:#64748b">…and ${data.projects.length - shown.length} more</p>` : '')));
    text.push('PROJECTS', ...shown.map((p) => `- ${p.name} (${[p.status, p.phase].filter(Boolean).join(', ')})`), '');
  }

  // Agents.
  if (d.agents && (d.agents.waiting || d.agents.filed)) {
    const a = d.agents;
    const line = `${a.filed} new item${a.filed === 1 ? '' : 's'} from the AI agents this ${frequency === 'weekly' ? 'week' : 'month'}, ${a.approved} approved, ${a.waiting} waiting for a decision.`;
    sections.push(section('AI agents', `<p style="margin:0;font-size:14px;color:#334155">${esc(line)} <a href="${app}/dashboard/agents" style="color:#0f766e">Open the inbox</a></p>`));
    text.push(`AI AGENTS: ${line}`, '');
  }

  // Alerts and movers.
  const alertLine = `${d.alerts.new_count} new alert${d.alerts.new_count === 1 ? '' : 's'}, ${d.alerts.open_count} still open.`;
  const movers = d.movers.map((m) => row(esc(m.name), `${num(m.previous)} → <strong>${num(m.current)}</strong>${m.unit ? ` ${esc(m.unit)}` : ''} <span style="color:#64748b">(${m.change_pct >= 0 ? '+' : ''}${m.change_pct}%)</span>`)).join('');
  sections.push(section('Operations', `<p style="margin:0 0 6px;font-size:14px;color:#334155">${esc(alertLine)}</p>${movers ? table(movers) : ''}`));
  text.push(`OPERATIONS: ${alertLine}`, ...d.movers.map((m) => `- ${m.name}: ${num(m.previous)} -> ${num(m.current)} (${m.change_pct >= 0 ? '+' : ''}${m.change_pct}%)`), '');

  if (d.freshness.metrics_with_data > 0 && d.freshness.stale_count > 0) {
    const msg = `${d.freshness.stale_count} of ${d.freshness.metrics_with_data} metrics have no recent data, so some figures above may be out of date.`;
    sections.push(section('Data', `<p style="margin:0;font-size:14px;color:#78350f">${esc(msg)}</p>`));
    text.push(`DATA: ${msg}`, '');
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b1f29;padding:22px 24px"><div style="font-size:13px;color:#67e8f9;font-weight:600">${label} · ${esc(range)}</div><div style="font-size:22px;color:#ffffff;font-weight:700;margin-top:4px">${esc(d.organization.name)}</div></td></tr>
<tr><td style="height:20px"></td></tr>
${sections.join('\n')}
<tr><td style="padding:8px 24px 24px"><a href="${app}/dashboard/aim" style="display:inline-block;background:#0b1f29;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:999px;padding:11px 20px">Open SigmaSense</a></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;line-height:18px;color:#64748b">You get this ${frequency} report because an admin of ${esc(d.organization.name)} added you in SigmaSense (AIM → Reports). Ask them to remove you if you no longer want it.</td></tr>
</table></td></tr></table></body></html>`;
  text.push(`Open SigmaSense: ${app}/dashboard/aim`, '', `You get this ${frequency} report because an admin of ${d.organization.name} added you in SigmaSense.`);
  return { subject, html, text: text.join('\n') };
}
