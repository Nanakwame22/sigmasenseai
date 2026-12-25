// Sends the executive report to the people each workspace's admins chose
// (report_subscriptions). Weekly: once per ISO week from Monday 8am local.
// Monthly: once per month from 8am local on the 1st. last_sent_key stops
// double sends; without RESEND_API_KEY nothing is marked as sent, so the
// first report goes out once email is configured.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { DigestData } from "../_shared/digest.ts";
import { renderExecReport, type ExecReportData, type ReportFrequency, type ReportSaving } from "../_shared/execReport.ts";
import { readingWindow, valueSavings, type ValuePeriod } from "../_shared/savings.ts";
import { lowerIsBetter } from "../run-agents/followThrough.ts";
import { isoWeek, localParts } from "./send-digests.ts";

const SEND_HOUR = 8;

/** The period key a report is due for now, or null if it isn't time yet. */
export function reportKey(frequency: ReportFrequency, local: { date: string; hour: number; weekday: number }): string | null {
  if (frequency === "weekly") return local.weekday > 0 || local.hour >= SEND_HOUR ? isoWeek(local.date) : null;
  const day = Number(local.date.slice(8, 10));
  return day > 1 || local.hour >= SEND_HOUR ? local.date.slice(0, 7) : null;
}

async function buildReport(db: SupabaseClient, orgId: string, frequency: ReportFrequency): Promise<ExecReportData | null> {
  const days = frequency === "weekly" ? 7 : 30;
  const { data: digest, error } = await db.rpc("ss_digest_data", { p_org: orgId, p_days: days });
  if (error || !digest) return null;
  const { data: agents } = await db.rpc("ss_digest_agents", { p_org: orgId, p_days: days });
  if (agents) (digest as DigestData).agents = agents;

  const { data: ps } = await db.from("dmaic_projects").select("id, name, phase, status, project_data")
    .eq("organization_id", orgId).in("status", ["active", "completed"]).order("updated_at", { ascending: false }).limit(50);
  const projects = (ps ?? []).filter((p) => (p.project_data as Record<string, unknown> | null)?.sample !== true && (p.project_data as Record<string, unknown> | null)?.sample !== "true");

  const savings: ReportSaving[] = [];
  const { data: models } = await db.from("savings_models")
    .select("project_id, metric_id, change_date, value_per_unit, value_period, one_time_cost").eq("organization_id", orgId);
  const now = Date.now();
  for (const m of models ?? []) {
    const project = (ps ?? []).find((p) => p.id === m.project_id);
    const { data: metric } = await db.from("metrics").select("name, target_value, baseline_value").eq("id", m.metric_id).maybeSingle();
    if (!project || !metric) continue;
    const w = readingWindow(m.change_date, now);
    const { data: rs } = await db.from("metric_data").select("value, timestamp").eq("metric_id", m.metric_id)
      .gte("timestamp", new Date(w.from).toISOString()).lte("timestamp", new Date(w.to).toISOString()).limit(10000);
    const r = valueSavings({
      readings: (rs ?? []) as Array<{ value: number; timestamp: string }>, changeDate: m.change_date, lowerIsBetter: lowerIsBetter(metric),
      valuePerUnit: Number(m.value_per_unit), period: m.value_period as ValuePeriod, oneTimeCost: Number(m.one_time_cost), nowMs: now,
    });
    savings.push({ project: project.name, status: r.status, annualValue: r.annualValue, valueToDate: r.valueToDate, evidence: r.test.evidence });
  }
  return {
    digest: digest as DigestData,
    projects: projects.map((p) => ({ name: p.name, phase: p.phase, status: p.status })),
    savings,
  };
}

export async function sendExecReports(db: SupabaseClient) {
  const result = { subscriptions: 0, due: 0, sent: 0, not_configured: 0, errors: 0 };
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const site = Deno.env.get("SITE_URL") || "https://www.sigmasenseai.com";

  const { data: subs, error } = await db.from("report_subscriptions")
    .select("id, organization_id, email, frequency, last_sent_key").eq("active", true).limit(2000);
  if (error) throw new Error(`report subscriptions: ${error.message}`);
  if (!subs?.length) return result;
  result.subscriptions = subs.length;

  const orgIds = [...new Set(subs.map((s) => s.organization_id))];
  const { data: orgs } = await db.from("organizations").select("id, timezone").in("id", orgIds);
  const tzFor = new Map((orgs ?? []).map((o) => [o.id, o.timezone || "UTC"]));
  const cache = new Map<string, ReturnType<typeof renderExecReport> | null>();

  for (const s of subs) {
    const frequency = s.frequency as ReportFrequency;
    const key = reportKey(frequency, localParts(tzFor.get(s.organization_id) ?? "UTC"));
    if (!key || key === s.last_sent_key) continue;
    result.due++;
    if (!resendKey) { result.not_configured++; continue; }

    const cacheKey = `${s.organization_id}:${frequency}`;
    if (!cache.has(cacheKey)) {
      const data = await buildReport(db, s.organization_id, frequency).catch(() => null);
      cache.set(cacheKey, data ? renderExecReport(data, frequency, site) : null);
    }
    const email = cache.get(cacheKey);
    if (!email) { result.errors++; continue; }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "SigmaSense <alerts@sigmasenseai.com>", to: [s.email], subject: email.subject, html: email.html, text: email.text }),
    }).catch(() => null);
    if (!res?.ok) { result.errors++; continue; }
    await db.from("report_subscriptions").update({ last_sent_key: key, last_sent_at: new Date().toISOString() }).eq("id", s.id);
    result.sent++;
  }
  return result;
}
