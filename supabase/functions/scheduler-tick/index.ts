// Background scheduler. pg_cron calls this every 5 minutes with a token kept
// in Supabase Vault. Each tick:
//   1. runs ETL pipelines that are due (live sources only),
//   2. checks newly arrived metric readings against the metric's thresholds,
//      its control chart (I-MR limits + the eight Nelson run rules) and the
//      organization's control plan,
//   3. about once an hour, runs the CPI checks (ED surge, lab escalation,
//      readmission) for every organization with mapped CPI metrics (cpi.ts)
//      flags metrics that stopped receiving data (freshness.ts) and sends
//      daily / weekly summary emails that are due (send-digests.ts),
//   4. delivers new alerts to members who set notification preferences,
// and records what it did in scheduler_runs.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CPI_INTERVAL_MINUTES, runCpiChecks } from "./cpi.ts";
import { checkFreshness } from "./freshness.ts";
import { sendDigests } from "./send-digests.ts";
import { sendExecReports } from "./send-exec-reports.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MAX_PIPELINES_PER_TICK = 5;
const FILE_SOURCE_TYPES = new Set(["xlsx", "xls", "csv", "json", "file", "upload", "excel"]);
const CONTROL_WINDOW = 50; // previous readings used for I-MR control limits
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

// ── Control-chart statistics (same formulas as src/services/sixSigma.ts) ────
const NELSON_RULES: Record<number, string> = {
  1: "One point beyond 3σ from the center line",
  2: "Nine points in a row on the same side of the center line",
  3: "Six points in a row steadily increasing or decreasing",
  4: "Fourteen points in a row alternating up and down",
  5: "Two of three points beyond 2σ on the same side",
  6: "Four of five points beyond 1σ on the same side",
  7: "Fifteen points in a row within 1σ of the center line",
  8: "Eight points in a row beyond 1σ on either side",
};

/** I-MR limits: center = mean, σ within = MR̄ / 1.128. */
function imr(values: number[]) {
  const mrs = values.slice(1).map((v, i) => Math.abs(v - values[i]));
  const mrBar = mrs.reduce((s, v) => s + v, 0) / mrs.length;
  const center = values.reduce((s, v) => s + v, 0) / values.length;
  const sigma = mrBar / 1.128;
  return { center, sigma, ucl: center + 3 * sigma, lcl: center - 3 * sigma };
}

/** Nelson rules completed by the LAST point of the series. */
function rulesAtLastPoint(values: number[], center: number, sigma: number): number[] {
  if (!(sigma > 0)) return [];
  const i = values.length - 1;
  const z = values.map((v) => (v - center) / sigma);
  const hit: number[] = [];
  if (Math.abs(z[i]) > 3) hit.push(1);
  if (i >= 8) { const w = z.slice(i - 8); if (w.every((x) => x > 0) || w.every((x) => x < 0)) hit.push(2); }
  if (i >= 5) {
    const w = values.slice(i - 5);
    if (w.every((x, k) => k === 0 || x > w[k - 1]) || w.every((x, k) => k === 0 || x < w[k - 1])) hit.push(3);
  }
  if (i >= 13) {
    const w = values.slice(i - 13);
    const d = w.slice(1).map((x, k) => Math.sign(x - w[k]));
    if (d.every((sg, k) => sg !== 0 && (k === 0 || sg === -d[k - 1]))) hit.push(4);
  }
  if (i >= 2) { const w = z.slice(i - 2); if (w.filter((x) => x > 2).length >= 2 || w.filter((x) => x < -2).length >= 2) hit.push(5); }
  if (i >= 4) { const w = z.slice(i - 4); if (w.filter((x) => x > 1).length >= 4 || w.filter((x) => x < -1).length >= 4) hit.push(6); }
  if (i >= 14 && z.slice(i - 14).every((x) => Math.abs(x) < 1)) hit.push(7);
  if (i >= 7 && z.slice(i - 7).every((x) => Math.abs(x) > 1)) hit.push(8);
  return hit;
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

  // Newest-dated new reading per metric. Not the most recently added: a bulk
  // load (a feed's whole history) adds its rows in no particular order.
  const latest = new Map<string, { value: number; timestamp: string }>();
  for (const r of fresh ?? []) {
    const prev = latest.get(r.metric_id);
    if (!prev || Date.parse(r.timestamp) > Date.parse(prev.timestamp)) latest.set(r.metric_id, { value: Number(r.value), timestamp: r.timestamp });
  }

  const result = { new_readings: fresh?.length ?? 0, metrics_checked: latest.size, alerts_created: 0, skipped_duplicates: 0 };
  if (!latest.size) return { result, created: [] as Array<NewAlert & { id: string }> };

  const { data: metrics } = await db
    .from("metrics")
    .select("id, name, unit, organization_id, upper_threshold, lower_threshold, category")
    .in("id", [...latest.keys()]);

  const { data: planItems } = await db
    .from("control_plan_items")
    .select("metric_id, variable, owner, lower_limit, upper_limit, reaction_plan")
    .in("metric_id", [...latest.keys()]);
  // deno-lint-ignore no-explicit-any
  const planByMetric = new Map<string, any[]>();
  for (const it of planItems ?? []) planByMetric.set(it.metric_id, [...(planByMetric.get(it.metric_id) ?? []), it]);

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

    // Rule B: control chart. Limits come from the previous readings (I-MR);
    // the new reading is checked against all eight Nelson rules.
    const { data: history } = await db
      .from("metric_data")
      .select("value")
      .eq("metric_id", m.id)
      .lt("timestamp", point.timestamp)
      .order("timestamp", { ascending: false })
      .limit(CONTROL_WINDOW);
    const previous = (history ?? []).map((h) => Number(h.value)).filter(Number.isFinite).reverse();
    if (previous.length >= MIN_CONTROL_POINTS && Number.isFinite(point.value)) {
      const lim = imr(previous);
      const rules = rulesAtLastPoint([...previous, point.value], lim.center, lim.sigma);
      const limitsText = `center ${fmt(lim.center)}${unit}, control limits ${fmt(lim.lcl)} to ${fmt(lim.ucl)}${unit} from the last ${previous.length} readings`;
      if (rules.includes(1)) {
        const dir = point.value > lim.center ? "above" : "below";
        candidates.push(base(m, "control_limit", "high",
          `${m.name} outside its control limits`,
          `${m.name} is ${fmt(point.value)}${unit}, ${dir} its control limits (${limitsText}). Nelson rule 1: ${NELSON_RULES[1]}.`));
      }
      const runRules = rules.filter((r) => r !== 1);
      if (runRules.length) {
        candidates.push(base(m, "run_rule", runRules.some((r) => r === 2 || r === 3 || r === 5) ? "medium" : "low",
          `${m.name}: control-chart pattern detected`,
          `The latest ${m.name} reading (${fmt(point.value)}${unit}) completes ${runRules.length === 1 ? "a run-rule pattern" : "run-rule patterns"}: ${runRules.map((r) => `rule ${r} (${NELSON_RULES[r]})`).join("; ")}. ${limitsText[0].toUpperCase()}${limitsText.slice(1)}.`));
      }
    }

    // Rule C: limits set in the organization's control plan.
    for (const item of planByMetric.get(m.id) ?? []) {
      const lo = item.lower_limit === null ? null : Number(item.lower_limit);
      const hi = item.upper_limit === null ? null : Number(item.upper_limit);
      const breach = hi !== null && point.value > hi ? `above the control plan's upper limit of ${fmt(hi)}${unit}`
        : lo !== null && point.value < lo ? `below the control plan's lower limit of ${fmt(lo)}${unit}` : null;
      if (!breach) continue;
      const who = item.owner ? ` Owner: ${item.owner}.` : "";
      const plan = item.reaction_plan ? ` Reaction plan: ${item.reaction_plan}` : "";
      const alert = base(m, "control_plan", "high",
        `${item.variable}: control plan limit crossed`,
        `${m.name} is ${fmt(point.value)}${unit}, ${breach} (reading at ${point.timestamp}).${who}${plan}`);
      if (item.reaction_plan) alert.actions = [item.reaction_plan, ...alert.actions.slice(1)];
      candidates.push(alert);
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
      actions: type === "threshold" || type === "control_plan"
        ? [`Review the latest ${m.name} readings`, "Check for a process or data change", "Assign an owner to investigate"]
        : type === "run_rule"
        ? [`Open the ${m.name} control chart and look at the recent run`, "Look for a shift, trend or change in the process", "Confirm whether the change is intended"]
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

type Deliverable = Pick<NewAlert, "organization_id" | "title" | "description" | "severity"> & { id: string };

async function deliver(db: SupabaseClient, alerts: Deliverable[]) {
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
      // People on a daily / weekly summary get alerts in that email instead,
      // except critical ones when they chose "always notify for critical".
      const critical = alert.severity === "critical";
      const realtime = !p.frequency || p.frequency === "immediate" || p.frequency === "realtime";
      if (!realtime && !(critical && p.critical_always)) continue;
      result.recipients++;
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

  // CPI checks run about once an hour; find when they last ran.
  const { data: lastCpi } = await db
    .from("scheduler_runs")
    .select("started_at")
    .eq("summary->cpi->>ran", "true")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const cpiDue = !lastCpi || Date.now() - new Date(lastCpi.started_at).getTime() >= CPI_INTERVAL_MINUTES * 60_000;

  const { data: run } = await db.from("scheduler_runs").insert({ status: "running" }).select("id, started_at").single();
  const summary: Record<string, unknown> = { since };
  let status = "completed";
  const toDeliver: Deliverable[] = [];

  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      summary[name] = await fn();
    } catch (e) {
      status = "completed_with_errors";
      summary[name] = { error: String(e instanceof Error ? e.message : e) };
    }
  };

  await step("etl", () => runDuePipelines(db));
  await step("monitoring", async () => {
    const { result, created } = await checkNewReadings(db, since);
    toDeliver.push(...created);
    return result;
  });
  if (cpiDue) {
    await step("cpi", async () => {
      const { result, created } = await runCpiChecks(db);
      toDeliver.push(...created);
      return { ran: true, ...result };
    });
    await step("freshness", async () => {
      const { result, created } = await checkFreshness(db);
      toDeliver.push(...created);
      return result;
    });
    await step("digests", () => sendDigests(db));
    await step("exec_reports", () => sendExecReports(db));
  } else {
    summary.cpi = { ran: false, reason: "ran within the last hour" };
  }
  await step("delivery", () => deliver(db, toDeliver));

  await db.from("scheduler_runs").update({ status, finished_at: new Date().toISOString(), summary }).eq("id", run!.id);
  return json({ ok: true, status, summary });
});
