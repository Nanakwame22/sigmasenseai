// Daily / weekly summary email. One renderer for both the scheduler (which
// sends it) and the digest-preview function (which shows it in the app), so
// what people preview is exactly what they get.

export type DigestPeriod = "daily" | "weekly";

export type DigestData = {
  organization: { id: string; name: string; timezone: string };
  period_days: number;
  since: string;
  generated_at: string;
  alerts: {
    new_count: number;
    by_severity: Record<string, number>;
    open_count: number;
    top_open: Array<{ title: string; severity: string | null; count: number; latest_at: string }>;
  };
  freshness: { metrics_with_data: number; stale_count: number; newest_at: string | null };
  integrations: { set_up: number; receiving: number; waiting: string[] };
  projects: { active: number; updated: number; completed: number };
  actions_completed: number;
  movers: Array<{ name: string; unit: string | null; current: number; previous: number; change_pct: number; target: number | null }>;
  /** Agent inbox activity (ss_digest_agents); absent in older data. */
  agents?: DigestAgents;
};

export type DigestAgents = {
  waiting: number;
  waiting_top: Array<{ title: string; priority: string; agent: string; kind: string }>;
  filed: number;
  approved: number;
  reports: number;
};

const AGENT_NAMES: Record<string, string> = {
  investigator: "Alert investigator", follow_through: "Follow-through", triage: "Alert triage", data_steward: "Data steward",
  project_copilot: "Project co-pilot", early_warning: "Early warning", sustain: "Sustain", analyst: "Delegated analyst",
};

const INTEGRATION_NAMES: Record<string, string> = {
  "ehr-epic": "Epic EHR",
  "ehr-cerner": "Oracle Health (Cerner)",
  "lab-lis": "Lab LIS",
  "bed-mgmt": "Bed management",
  "scheduling": "Staff scheduling",
  "adt-real": "ADT feed",
  "fhir-gateway": "FHIR gateway",
  "biomedical": "Biomedical devices",
};

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function fmtDate(iso: string, tz: string, withYear = false) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) })
      .format(new Date(iso));
  } catch {
    return new Date(iso).toDateString();
  }
}

function daysAgo(iso: string) {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function num(v: number) {
  return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
}

const SEVERITY_STYLE: Record<string, string> = {
  critical: "background:#fee2e2;color:#991b1b",
  high: "background:#ffedd5;color:#9a3412",
  medium: "background:#e0f2fe;color:#075985",
  low: "background:#dcfce7;color:#166534",
};

export function renderDigest(d: DigestData, period: DigestPeriod, siteUrl: string) {
  const tz = d.organization.timezone || "UTC";
  const label = period === "weekly" ? "Weekly summary" : "Daily summary";
  const range = period === "weekly"
    ? `${fmtDate(d.since, tz)} – ${fmtDate(d.generated_at, tz, true)}`
    : fmtDate(d.generated_at, tz, true);
  const stale = d.freshness.stale_count > 0 && d.freshness.metrics_with_data > 0;
  const allStale = stale && d.freshness.stale_count === d.freshness.metrics_with_data;
  const app = siteUrl.replace(/\/$/, "");

  // Subject: the two things worth knowing before opening it.
  const subjectBits = [
    d.agents && d.agents.waiting > 0 ? `${d.agents.waiting} waiting on you` : null,
    d.alerts.new_count > 0 ? `${d.alerts.new_count} new alert${d.alerts.new_count === 1 ? "" : "s"}` : "no new alerts",
    allStale && d.freshness.newest_at ? `data ${daysAgo(d.freshness.newest_at)} days old` : stale ? `${d.freshness.stale_count} metrics overdue` : null,
  ].filter(Boolean);
  const subject = `${d.organization.name} ${label.toLowerCase()}: ${subjectBits.join(" · ")}`;

  const textLines: string[] = [`${d.organization.name} — ${label} (${range})`, ""];
  const sections: string[] = [];

  // Data freshness warning first: it changes how to read everything else.
  if (stale) {
    const msg = allStale && d.freshness.newest_at
      ? `Your data has stopped updating. The newest reading is from ${fmtDate(d.freshness.newest_at, tz, true)} (${daysAgo(d.freshness.newest_at)} days ago), so alerts and CPI checks have nothing current to work with.`
      : `${d.freshness.stale_count} of ${d.freshness.metrics_with_data} metrics are overdue for new data.`;
    sections.push(`<tr><td style="padding:0 24px 16px"><div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:10px;padding:12px 14px;color:#78350f;font-size:14px;line-height:20px"><strong>Data is out of date.</strong> ${esc(msg)} <a href="${app}/dashboard/metrics?filter=stale" style="color:#78350f">See which metrics</a></div></td></tr>`);
    textLines.push(`DATA IS OUT OF DATE: ${msg}`, "");
  }

  // Key numbers
  const kpis: Array<[string, number]> = [
    ["New alerts", d.alerts.new_count],
    ["Open alerts", d.alerts.open_count],
    ["Active projects", d.projects.active],
    ["Actions done", d.actions_completed],
  ];
  sections.push(`<tr><td style="padding:0 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${kpis
    .map(([k, v]) => `<td width="25%" style="padding:4px"><div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:700;color:#0b1f29">${v}</div><div style="font-size:12px;color:#64748b;margin-top:2px">${k}</div></div></td>`)
    .join("")}</tr></table></td></tr>`);
  textLines.push(...kpis.map(([k, v]) => `${k}: ${v}`), "");

  // Open alerts
  if (d.alerts.top_open.length) {
    const rows = d.alerts.top_open.map((a) => {
      const sev = (a.severity ?? "low").toLowerCase();
      return `<tr><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;color:#0f172a"><span style="${SEVERITY_STYLE[sev] ?? SEVERITY_STYLE.low};font-size:11px;font-weight:600;border-radius:999px;padding:2px 8px;margin-right:8px;text-transform:capitalize">${esc(sev)}</span>${esc(a.title)}${a.count > 1 ? ` <span style="color:#64748b">×${a.count}</span>` : ""}</td></tr>`;
    }).join("");
    sections.push(section("Needs attention", `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table><p style="margin:10px 0 0;font-size:13px"><a href="${app}/dashboard/alerts" style="color:#0f766e">Review all ${d.alerts.open_count} open alerts</a></p>`));
    textLines.push("NEEDS ATTENTION", ...d.alerts.top_open.map((a) => `- [${a.severity ?? "low"}] ${a.title}${a.count > 1 ? ` (x${a.count})` : ""}`), "");
  }

  // Agent inbox: what the agents need decided.
  if (d.agents && (d.agents.waiting > 0 || d.agents.filed > 0)) {
    const a = d.agents;
    const rows = a.waiting_top.map((w) => {
      const pr = (w.priority ?? "low").toLowerCase();
      return `<tr><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;color:#0f172a"><span style="${SEVERITY_STYLE[pr] ?? SEVERITY_STYLE.low};font-size:11px;font-weight:600;border-radius:999px;padding:2px 8px;margin-right:8px;text-transform:capitalize">${esc(pr)}</span>${esc(w.title)} <span style="color:#64748b">· ${esc(AGENT_NAMES[w.agent] ?? w.agent)}</span></td></tr>`;
    }).join("");
    const span = period === "weekly" ? "this week" : "today";
    const line = `${a.filed} new item${a.filed === 1 ? "" : "s"} from the agents ${span}, ${a.approved} approved${a.reports ? `, ${a.reports} analyst report${a.reports === 1 ? "" : "s"}` : ""}.`;
    sections.push(section(a.waiting ? `Waiting on you (${a.waiting})` : "AI agents", `${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>` : ""}<p style="margin:10px 0 0;font-size:13px;color:#475569">${esc(line)} <a href="${app}/dashboard/agents" style="color:#0f766e">Open the agent inbox</a></p>`));
    textLines.push(a.waiting ? `WAITING ON YOU (${a.waiting})` : "AI AGENTS", ...a.waiting_top.map((w) => `- [${w.priority}] ${w.title} (${AGENT_NAMES[w.agent] ?? w.agent})`), line, "");
  }

  // Metric movers
  if (d.movers.length) {
    const rows = d.movers.map((m) => {
      const up = m.change_pct >= 0;
      const unit = m.unit ? ` ${esc(m.unit)}` : "";
      return `<tr><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;color:#0f172a">${esc(m.name)}</td><td style="padding:8px 0;border-top:1px solid #f1f5f9;font-size:14px;text-align:right;white-space:nowrap;color:#334155">${num(m.previous)} → <strong>${num(m.current)}</strong>${unit} <span style="color:#64748b">(${up ? "+" : ""}${m.change_pct}%)</span></td></tr>`;
    }).join("");
    sections.push(section(`Biggest changes vs the ${period === "weekly" ? "week" : "day"} before`, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`));
    textLines.push("BIGGEST CHANGES", ...d.movers.map((m) => `- ${m.name}: ${num(m.previous)} -> ${num(m.current)}${m.unit ? " " + m.unit : ""} (${m.change_pct >= 0 ? "+" : ""}${m.change_pct}%)`), "");
  } else if (d.freshness.metrics_with_data > 0) {
    sections.push(section("Biggest changes", `<p style="margin:0;font-size:14px;color:#475569">Nothing to compare: no metric has readings in both this ${period === "weekly" ? "week" : "day"} and the one before.</p>`));
    textLines.push("BIGGEST CHANGES: nothing to compare (no readings in both periods).", "");
  }

  // Projects
  sections.push(section("Improvement projects", `<p style="margin:0;font-size:14px;color:#334155">${d.projects.active} active · ${d.projects.updated} updated · ${d.projects.completed} completed this ${period === "weekly" ? "week" : "day"}. <a href="${app}/dashboard/dmaic" style="color:#0f766e">Open projects</a></p>`));
  textLines.push(`PROJECTS: ${d.projects.active} active, ${d.projects.updated} updated, ${d.projects.completed} completed`, "");

  // Integrations
  const integ = d.integrations.set_up === 0
    ? `No live data feeds are set up yet. <a href="${app}/dashboard/cpi?tab=integrations" style="color:#0f766e">Connect a system</a> so alerts and CPI checks run on current data.`
    : `${d.integrations.receiving} of ${d.integrations.set_up} receiving data in the last 24 hours.${d.integrations.waiting.length ? ` Waiting: ${d.integrations.waiting.map((w) => esc(INTEGRATION_NAMES[w] ?? w)).join(", ")}.` : ""}`;
  sections.push(section("Data feeds", `<p style="margin:0;font-size:14px;color:#334155">${integ}</p>`));
  textLines.push(`DATA FEEDS: ${integ.replace(/<[^>]+>/g, "")}`, "");

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b1f29;padding:22px 24px"><div style="font-size:13px;color:#67e8f9;font-weight:600">${label} · ${esc(range)}</div><div style="font-size:22px;color:#ffffff;font-weight:700;margin-top:4px">${esc(d.organization.name)}</div></td></tr>
<tr><td style="height:20px"></td></tr>
${sections.join("\n")}
<tr><td style="padding:8px 24px 24px"><a href="${app}/dashboard" style="display:inline-block;background:#0b1f29;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:999px;padding:11px 20px">Open SigmaSense</a></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;line-height:18px;color:#64748b">You get this because you chose a ${period} summary in alert settings. To change it, open Alerts and then Settings in SigmaSense.</td></tr>
</table></td></tr></table></body></html>`;

  textLines.push(`Open SigmaSense: ${app}/dashboard`, "", `You get this because you chose a ${period} summary in alert settings.`);
  return { subject, html, text: textLines.join("\n") };

  function section(title: string, body: string) {
    return `<tr><td style="padding:12px 24px"><div style="font-size:13px;font-weight:700;color:#0b1f29;margin-bottom:8px">${esc(title)}</div>${body}</td></tr>`;
  }
}
