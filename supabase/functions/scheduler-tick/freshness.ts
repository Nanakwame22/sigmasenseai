// Hourly: tell people when a metric that was updating regularly stops.
//
// Uses public.ss_metric_freshness_internal (cadence = median gap of the last
// 20 readings; stale after 3 cadences, at least an hour). One alert per
// organization lists the metrics that went quiet since its previous
// "stopped updating" alert, so each stall is reported once. Only stalls that
// began in the last 7 days count: feeds that died long ago are shown on the
// dashboard instead of arriving as a pile of alerts.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const RECENT_DAYS = 7;

type Row = {
  organization_id: string;
  metric_id: string;
  name: string;
  is_sample: boolean;
  last_at: string;
  cadence_seconds: number | null;
  is_stale: boolean;
  became_stale_at: string;
};

export type FreshnessAlert = {
  id: string;
  organization_id: string;
  metric_id: string | null;
  title: string;
  message: string;
  description: string;
  severity: "critical" | "high" | "medium" | "low";
  alert_type: string;
  category: string;
  status: "new";
  is_read: false;
  auto_generated: true;
  actions: string[];
};

function every(seconds: number | null) {
  if (!seconds) return null;
  const h = seconds / 3600;
  if (h <= 1.1) return "every hour";
  if (h < 23) return `about every ${Math.round(h)} hours`;
  const d = h / 24;
  return d <= 1.1 ? "every day" : `about every ${Math.round(d)} days`;
}

export async function checkFreshness(db: SupabaseClient) {
  const result = { stale_metrics: 0, recently_stale: 0, organizations_alerted: 0, alerts_created: 0 };
  const created: FreshnessAlert[] = [];

  const { data, error } = await db.rpc("ss_metric_freshness_internal");
  if (error) throw new Error(`freshness: ${error.message}`);
  const rows = (data ?? []) as Row[];

  const recentSince = Date.now() - RECENT_DAYS * 86_400_000;
  const stale = rows.filter((r) => r.is_stale && !r.is_sample);
  result.stale_metrics = stale.length;
  const recent = stale.filter((r) => new Date(r.became_stale_at).getTime() > recentSince);
  result.recently_stale = recent.length;

  const byOrg = new Map<string, Row[]>();
  for (const r of recent) byOrg.set(r.organization_id, [...(byOrg.get(r.organization_id) ?? []), r]);

  for (const [orgId, list] of byOrg) {
    const { data: last } = await db
      .from("alerts")
      .select("created_at")
      .eq("organization_id", orgId)
      .eq("alert_type", "stale_data")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const lastAt = last ? new Date(last.created_at).getTime() : 0;
    const fresh = list.filter((r) => new Date(r.became_stale_at).getTime() > lastAt);
    if (!fresh.length) continue;

    fresh.sort((a, b) => b.last_at.localeCompare(a.last_at));
    const lines = fresh.map((r) => {
      const usual = every(r.cadence_seconds);
      return `${r.name}: last reading ${new Date(r.last_at).toUTCString()}${usual ? `, usually updates ${usual}` : ""}.`;
    });
    const title = fresh.length === 1 ? `${fresh[0].name} stopped updating` : `${fresh.length} metrics stopped updating`;
    const alert = {
      organization_id: orgId,
      metric_id: fresh.length === 1 ? fresh[0].metric_id : null,
      title,
      message: title,
      description: `New readings have stopped arriving, so dashboards, alerts and CPI checks for ${fresh.length === 1 ? "this metric are" : "these metrics are"} working from old data. ${lines.join(" ")}`,
      severity: "high" as const,
      alert_type: "stale_data",
      category: "Data quality",
      status: "new" as const,
      is_read: false as const,
      auto_generated: true as const,
      actions: ["Check the data source connection", "Look at the latest ETL pipeline run", "Upload newer data if the feed is manual"],
    };
    const { data: inserted, error: insErr } = await db.from("alerts").insert(alert).select("id").single();
    if (insErr) throw new Error(`stale alert: ${insErr.message}`);
    created.push({ ...alert, id: inserted.id });
    result.organizations_alerted++;
    result.alerts_created++;
  }

  return { result, created };
}
