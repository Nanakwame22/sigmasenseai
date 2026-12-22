// Background scheduler. pg_cron calls this every 5 minutes with a token kept
// in Supabase Vault. Each tick:
//   1. runs ETL pipelines that are due (live sources only),
//   2. checks newly arrived metric readings against explicit rules,
//   3. delivers new alerts to members who set notification preferences,
// and records what it did in scheduler_runs.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MAX_PIPELINES_PER_TICK = 5;
const FILE_SOURCE_TYPES = new Set(["xlsx", "xls", "csv", "json", "file", "upload", "excel"]);
const CONTROL_WINDOW = 30; // previous readings used for ±3σ limits
const MIN_CONTROL_POINTS = 10;
const DEDUPE_HOURS = 24;

function nextRun(schedule: string, from = new Date()): string | null {
  const d = new Date(from);
  switch (schedule) {
    case "hourly": d.setHours(d.getHours() + 1); break;
    case "daily": d.setDate(d.getDate() + 1); break;
    case "weekly": d.setDate(d.getDate() + 7); break;
    case "monthly": d.setMonth(d.getMonth() + 1); break;
    default: return null;
  }
  return d.toISOString();
}

// ── 1. Scheduled ETL ─────────────────────────────────────────────────────────
async function runDuePipelines(db: SupabaseClient) {
  const now = new Date().toISOString();
  const { data: due, error } = await db
    .from("etl_pipelines")
    .select("id, name, organization_id, schedule, next_run_at, source_id, data_sources(type)")
    .eq("status", "active")
    .in("schedule", ["hourly", "daily", "weekly", "monthly"])
    .or(`next_run_at.is.null,next_run_at.lte.${now}`)
    .order("next_run_at", { ascending: true, nullsFirst: true })
    .limit(50);
  if (error) throw new Error(`pipelines: ${error.message}`);

  const result = { due: due?.length ?? 0, ran: 0, succeeded: 0, failed: 0, skipped_file_sources: 0, runs: [] as unknown[] };
  for (const p of due ?? []) {
    // deno-lint-ignore no-explicit-any
    const sourceType = String((p as any).data_sources?.type ?? "").toLowerCase();
    if (FILE_SOURCE_TYPES.has(sourceType)) {
      // A static upload never changes; re-importing it would duplicate data.
      result.skipped_file_sources++;
      continue;
    }
    if (result.ran >= MAX_PIPELINES_PER_TICK) break;

    // Claim the run first so overlapping ticks never run it twice and a
    // failing pipeline waits for its next slot instead of retrying every tick.
    const claimNext = nextRun(p.schedule);
    let claim = db.from("etl_pipelines").update({ next_run_at: claimNext }).eq("id", p.id);
    claim = p.next_run_at ? claim.eq("next_run_at", p.next_run_at) : claim.is("next_run_at", null);
    const { data: claimed } = await claim.select("id");
    if (!claimed?.length) continue;

    result.ran++;
    try {
      // Large sources are processed in batches; follow them to the end.
      let payload: Record<string, unknown> = { pipelineId: p.id };
      let res: Response | null = null;
      // deno-lint-ignore no-explicit-any
      let body: any = {};
      for (let batch = 0; batch < 50; batch++) {
        res = await fetch(`${SUPABASE_URL}/functions/v1/run-etl-pipeline`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify(payload),
        });
        body = await res.json().catch(() => ({}));
        if (!res.ok || body?.error || !body?.has_more) break;
        payload = { pipelineId: p.id, existingRunId: body.runId, batchOffset: body.next_batch_offset };
      }
      const ok = !!res?.ok && !body?.error && body?.success !== false;
      ok ? result.succeeded++ : result.failed++;
      result.runs.push({ pipeline: p.name, status: res?.status ?? null, ok, message: body?.message ?? body?.error ?? null });
    } catch (e) {
      result.failed++;
      result.runs.push({ pipeline: p.name, ok: false, message: String(e) });
    }
  }
  return result;
}

// ── 2. Monitoring of newly arrived readings ─────────────────────────────────
type NewAlert = {
  organization_id: string;
  metric_id: string;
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

const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

async function checkNewReadings(db: SupabaseClient, since: string) {
  const { data: fresh, error } = await db
    .from("metric_data")
    .select("metric_id, value, timestamp, created_at")
    .gt("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) throw new Error(`metric_data: ${error.message}`);

  // Latest new reading per metric.
  const latest = new Map<string, { value: number; timestamp: string }>();
  for (const r of fresh ?? []) if (!latest.has(r.metric_id)) latest.set(r.metric_id, { value: Number(r.value), timestamp: r.timestamp });

  const result = { new_readings: fresh?.length ?? 0, metrics_checked: latest.size, alerts_created: 0, skipped_duplicates: 0 };
  if (!latest.size) return { result, created: [] as Array<NewAlert & { id: string }> };

  const { data: metrics } = await db
    .from("metrics")
    .select("id, name, unit, organization_id, upper_threshold, lower_threshold, category")
    .in("id", [...latest.keys()]);

  const candidates: NewAlert[] = [];
  for (const m of metrics ?? []) {
    const point = latest.get(m.id)!;
    const unit = m.unit ? ` ${m.unit}` : "";

    // Rule A: outside the metric's own thresholds.
    const upper = m.upper_threshold === null ? null : Number(m.upper_threshold);
    const lower = m.lower_threshold === null ? null : Number(m.lower_threshold);
    if (upper !== null && point.value > upper) {
      candidates.push(base(m, "threshold", "high",
        `${m.name} above its upper threshold`,
        `${m.name} is ${fmt(point.value)}${unit}, above its upper threshold of ${fmt(upper)}${unit} (reading at ${point.timestamp}).`));
    } else if (lower !== null && point.value < lower) {
      candidates.push(base(m, "threshold", "high",
        `${m.name} below its lower threshold`,
        `${m.name} is ${fmt(point.value)}${unit}, below its lower threshold of ${fmt(lower)}${unit} (reading at ${point.timestamp}).`));
    }

    // Rule B: outside ±3σ of the previous readings (control-chart rule 1).
    const { data: history } = await db
      .from("metric_data")
      .select("value")
      .eq("metric_id", m.id)
      .lt("timestamp", point.timestamp)
      .order("timestamp", { ascending: false })
      .limit(CONTROL_WINDOW);
    const values = (history ?? []).map((h) => Number(h.value)).filter(Number.isFinite);
    if (values.length >= MIN_CONTROL_POINTS) {
      const mean = values.reduce((s, v) => s + v, 0) / values.length;
      const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1));
      if (sd > 0 && Math.abs(point.value - mean) > 3 * sd) {
        const dir = point.value > mean ? "above" : "below";
        candidates.push(base(m, "control_limit", "medium",
          `${m.name} outside its normal range`,
          `${m.name} is ${fmt(point.value)}${unit}, ${dir} the 3-sigma limit of its last ${values.length} readings (mean ${fmt(mean)}${unit}, limits ${fmt(mean - 3 * sd)} to ${fmt(mean + 3 * sd)}${unit}).`));
      }
    }
  }

  // De-duplicate: one open alert per metric and rule per 24 hours.
  const created: Array<NewAlert & { id: string }> = [];
  const dedupeSince = new Date(Date.now() - DEDUPE_HOURS * 3600_000).toISOString();
  for (const a of candidates) {
    const { data: open } = await db
      .from("alerts")
      .select("id")
      .eq("metric_id", a.metric_id)
      .eq("alert_type", a.alert_type)
      .in("status", ["new", "acknowledged"])
      .gte("created_at", dedupeSince)
      .limit(1);
    if (open?.length) { result.skipped_duplicates++; continue; }
    const { data: inserted, error: insErr } = await db.from("alerts").insert(a).select("id").single();
    if (insErr) throw new Error(`alerts insert: ${insErr.message}`);
    created.push({ ...a, id: inserted.id });
    result.alerts_created++;
  }
  return { result, created };

  // deno-lint-ignore no-explicit-any
  function base(m: any, type: string, severity: NewAlert["severity"], title: string, description: string): NewAlert {
    return {
      organization_id: m.organization_id,
      metric_id: m.id,
      title,
      message: title,
      description,
      severity,
      alert_type: type,
      category: m.category || "Monitoring",
      status: "new",
      is_read: false,
      auto_generated: true,
      actions: type === "threshold"
        ? [`Review the latest ${m.name} readings`, "Check for a process or data change", "Assign an owner to investigate"]
        : [`Check whether the ${m.name} reading is valid`, "Look for a special cause in the process", "Monitor the next readings"],
    };
  }
}

// ── 3. Delivery ─────────────────────────────────────────────────────────────
function inQuietHours(start: string | null, end: string | null) {
  if (!start || !end) return false;
  const now = new Date();
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  return s <= e ? cur >= s && cur <= e : cur >= s || cur <= e;
}

async function deliver(db: SupabaseClient, alerts: Array<NewAlert & { id: string }>) {
  const result = { alerts: alerts.length, recipients: 0, email: 0, slack: 0, sms: 0, suppressed: 0, not_configured: 0, errors: 0 };
  if (!alerts.length) return result;
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const twilio = { sid: Deno.env.get("TWILIO_ACCOUNT_SID"), token: Deno.env.get("TWILIO_AUTH_TOKEN"), from: Deno.env.get("TWILIO_FROM_NUMBER") };
  const site = Deno.env.get("SITE_URL") || "https://www.sigmasenseai.com";

  const orgIds = [...new Set(alerts.map((a) => a.organization_id))];
  const { data: prefs } = await db.from("alert_preferences").select("*").in("organization_id", orgIds);
  const { data: members } = await db
    .from("user_organizations")
    .select("user_id, organization_id")
    .in("organization_id", orgIds)
    .eq("status", "active");
  const activeMember = new Set((members ?? []).map((m) => `${m.organization_id}:${m.user_id}`));

  for (const alert of alerts) {
    for (const p of (prefs ?? []).filter((x) => x.organization_id === alert.organization_id && activeMember.has(`${x.organization_id}:${x.user_id}`))) {
      if (p.frequency && p.frequency !== "immediate" && p.frequency !== "realtime") continue; // digests are not sent yet
      result.recipients++;
      const critical = alert.severity === "critical";
      if (inQuietHours(p.quiet_hours_start, p.quiet_hours_end) && !(critical && p.critical_always)) { result.suppressed++; continue; }
      const subject = `[${alert.severity.toUpperCase()}] ${alert.title}`;
      const text = `${alert.description}\n\nOpen SigmaSense: ${site}/dashboard/alerts`;

      if (p.email_enabled && p.notification_email) {
        if (!resendKey) result.not_configured++;
        else {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: "SigmaSense Alerts <alerts@sigmasenseai.com>", to: [p.notification_email], subject, text }),
          }).catch(() => null);
          r?.ok ? result.email++ : result.errors++;
        }
      }
      if (p.slack_enabled && p.slack_webhook_url) {
        const r = await fetch(p.slack_webhook_url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: `*${subject}*\n${alert.description}\n<${site}/dashboard/alerts|Open alerts>`, ...(p.slack_channel ? { channel: p.slack_channel } : {}) }),
        }).catch(() => null);
        r?.ok ? result.slack++ : result.errors++;
      }
      if (p.sms_enabled && p.sms_phone) {
        if (!twilio.sid || !twilio.token || !twilio.from) result.not_configured++;
        else {
          const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilio.sid}/Messages.json`, {
            method: "POST",
            headers: { Authorization: `Basic ${btoa(`${twilio.sid}:${twilio.token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ To: p.sms_phone, From: twilio.from, Body: `${subject}: ${alert.description}`.slice(0, 320) }).toString(),
          }).catch(() => null);
          r?.ok ? result.sms++ : result.errors++;
        }
      }
    }
  }
  return result;
}

// ── Entry ───────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const db = createClient(SUPABASE_URL, SERVICE_KEY);

  const token = req.headers.get("x-scheduler-token") ?? "";
  const { data: ok } = token ? await db.rpc("ss_scheduler_token_ok", { token }) : { data: false };
  if (ok !== true) return json({ error: "Unauthorized" }, 401);

  const { data: last } = await db
    .from("scheduler_runs")
    .select("started_at")
    .eq("status", "completed")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // Readings that arrived since the last successful tick (first run: last 10 minutes).
  const since = last?.started_at ?? new Date(Date.now() - 10 * 60_000).toISOString();

  const { data: run } = await db.from("scheduler_runs").insert({ status: "running" }).select("id, started_at").single();
  const summary: Record<string, unknown> = { since };
  let status = "completed";
  for (const [name, step] of [
    ["etl", () => runDuePipelines(db)],
    ["monitoring", async () => {
      const { result, created } = await checkNewReadings(db, since);
      summary.delivery = await deliver(db, created);
      return result;
    }],
  ] as const) {
    try {
      summary[name] = await step();
    } catch (e) {
      status = "completed_with_errors";
      summary[name] = { error: String(e instanceof Error ? e.message : e) };
    }
  }

  await db.from("scheduler_runs").update({ status, finished_at: new Date().toISOString(), summary }).eq("id", run!.id);
  return json({ ok: true, status, summary });
});
