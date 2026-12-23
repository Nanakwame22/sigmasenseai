// Hourly CPI checks, run by scheduler-tick so they work while nobody has the
// CPI page open. For every organization with mapped CPI metrics it:
//   1. rebuilds the domain snapshots from the latest readings (same formula
//      as src/hooks/useCPIData.ts buildLiveDomains),
//   2. runs the ED surge, lab escalation and readmission rules (same
//      thresholds as the manual checks) on domains with readings from the
//      last 24 hours, skipping workflows the organization switched off,
//   3. posts to the CPI feed and raises an alert for delivery. A rule that
//      is still firing stays quiet for 24 hours or until someone acknowledges
//      it, so an ongoing problem is not repeated every hour.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const CPI_INTERVAL_MINUTES = 55; // ~hourly on a 5-minute tick
const FRESH_HOURS = 24;
const REPEAT_HOURS = 24;

const LIVE_METRICS = [
  "ED Wait Time",
  "Available Beds",
  "Occupied Beds",
  "Patients Per Nurse",
  "Readmission Risk",
  "Discharges Pending",
  "LOS Average Hours",
  "Critical Labs Unacknowledged",
];

// Optional tiles, first matching metric name wins (as on the CPI page).
const OPTIONAL: Record<string, { names: string[]; lowerIsBetter?: boolean }> = {
  edPatients: { names: ["ED Current Patients", "ED Census", "ED Patients"] },
  lwbs: { names: ["LWBS", "LWBS Rate", "Left Without Being Seen"] },
  admissions: { names: ["Admissions Per Day", "ADT Velocity", "Daily Admissions"], lowerIsBetter: false },
  transfers: { names: ["Pending Transfers"] },
  cleaningQueue: { names: ["Bed Cleaning Queue", "Cleaning Queue"] },
  turnTime: { names: ["Bed Turnaround Time", "Dirty Bed Turn Time"] },
  labTat: { names: ["Lab Turnaround Time", "Lab TAT"] },
  pendingLabs: { names: ["Pending Lab Results", "Pending Results"] },
  handoff: { names: ["Handoff Compliance", "Handoff Compliance Rate"], lowerIsBetter: false },
  carePlans: { names: ["Care Plan Updates"], lowerIsBetter: false },
  escalations: { names: ["Open Escalations", "Escalations Open"] },
  rnCoverage: { names: ["RN Coverage", "RN Coverage Rate"], lowerIsBetter: false },
  overtime: { names: ["Overtime Hours"] },
  openShifts: { names: ["Open Shifts"] },
  highRisk: { names: ["High Risk Patients", "High-Risk Patients"] },
  interventions: { names: ["Active Interventions", "Interventions Active"], lowerIsBetter: false },
  beforeNoon: { names: ["Discharge Before Noon", "Discharges Before Noon"], lowerIsBetter: false },
  dischargeDelay: { names: ["Avg Discharge Delay", "Discharge Delay"] },
};
const ALL_NAMES = [...LIVE_METRICS, ...Object.values(OPTIONAL).flatMap((o) => o.names)];

type Metric = { id: string; name: string; unit: string | null; current_value: number | null; target_value: number | null };
type Reading = { metric: Metric | null; current: number | null; previous: number | null; latestAt: string | null };
type Status = "stable" | "elevated" | "critical";
type Domain = {
  domain_id: string;
  risk_score: number;
  status: Status;
  has_data: boolean;
  latest_at: string | null;
  metrics: Record<string, string | boolean>;
  predictive_insight: string;
  alerts_count: number;
};

// ── Formula (mirrors useCPIData.ts) ─────────────────────────────────────────
function formatValue(value: number | null, unit: string | null | undefined) {
  if (value === null || Number.isNaN(value)) return "—";
  const u = (unit || "").toLowerCase();
  if (u === "minutes" || u === "min") return `${value.toFixed(1)}m`;
  if (u === "hours" || u === "hour" || u === "h") return `${value.toFixed(1)}h`;
  if (u === "beds" || u === "count") return `${Math.round(value)}`;
  if (u === "ratio") return value.toFixed(1);
  if (u === "probability") return `${Math.round(value * 100)}%`;
  return value.toFixed(1);
}

function delta(current: number | null, previous: number | null, unit: string | null | undefined) {
  if (current === null || previous === null) return undefined;
  const d = current - previous;
  if (Math.abs(d) < 0.01) return "0";
  const u = (unit || "").toLowerCase();
  const p = d > 0 ? "+" : "";
  if (u === "probability") return `${p}${Math.round(d * 100)} pts`;
  if (u === "beds" || u === "count") return `${p}${Math.round(d)}`;
  return `${p}${d.toFixed(1)}`;
}

function health(current: number | null, target: number | null, lowerIsBetter: boolean) {
  if (current === null || Number.isNaN(current)) return { risk: 0, status: "stable" as Status, hasData: false };
  const band = (r: number): Status => (r >= 75 ? "critical" : r >= 45 ? "elevated" : "stable");
  if (!target || target <= 0) {
    const risk = Math.max(0, Math.min(100, current));
    return { risk, status: band(risk), hasData: true };
  }
  const risk = lowerIsBetter
    ? current <= target ? 20 : Math.min(100, 20 + ((current - target) / target) * 80)
    : current >= target ? 20 : Math.min(100, 20 + ((target - current) / target) * 80);
  return { risk: Math.round(Math.max(0, Math.min(100, risk))), status: band(risk), hasData: true };
}

function buildDomains(metrics: Metric[], points: Map<string, Array<{ value: number; timestamp: string }>>): Domain[] {
  const byName = new Map(metrics.map((m) => [m.name.trim().toLowerCase(), m]));
  const read = (name: string): Reading => {
    const metric = byName.get(name.toLowerCase()) ?? null;
    if (!metric) return { metric: null, current: null, previous: null, latestAt: null };
    const pts = points.get(metric.id) ?? [];
    return {
      metric,
      current: pts[0]?.value ?? (metric.current_value === null ? null : Number(metric.current_value)),
      previous: pts[1]?.value ?? pts[0]?.value ?? null,
      latestAt: pts[0]?.timestamp ?? null,
    };
  };
  const opt = (key: string) => {
    const { names, lowerIsBetter = true } = OPTIONAL[key];
    for (const n of names) {
      const v = read(n);
      if (v.metric && v.current !== null) {
        const prev = v.previous ?? v.current;
        return { value: formatValue(v.current, v.metric.unit), delta: delta(v.current, v.previous, v.metric.unit) ?? "0", positive: lowerIsBetter ? v.current <= prev : v.current >= prev };
      }
    }
    return { value: "—", delta: "0", positive: false };
  };
  const tiles = (prefix: string, key: string) => {
    const o = opt(key);
    return { [prefix]: o.value, [`${prefix}_delta`]: o.delta, [`${prefix}_positive`]: o.positive };
  };
  const main = (prefix: string, r: Reading, lowerIsBetter = true) => ({
    [prefix]: formatValue(r.current, r.metric?.unit),
    [`${prefix}_delta`]: delta(r.current, r.previous, r.metric?.unit) ?? "0",
    [`${prefix}_positive`]: lowerIsBetter
      ? (r.current ?? 0) <= (r.previous ?? r.current ?? 0)
      : (r.current ?? 0) >= (r.previous ?? r.current ?? 0),
  });
  const offTarget = (h: { status: Status; hasData: boolean }) => (h.hasData && h.status !== "stable" ? 1 : 0);

  const wait = read("ED Wait Time");
  const available = read("Available Beds");
  const ppn = read("Patients Per Nurse");
  const readm = read("Readmission Risk");
  const discharges = read("Discharges Pending");
  const los = read("LOS Average Hours");
  const labs = read("Critical Labs Unacknowledged");

  const ed = health(wait.current, wait.metric?.target_value ?? 30, true);
  const inpatient = health(los.current, los.metric?.target_value ?? 24, true);
  const beds = health(available.current, available.metric?.target_value ?? 10, false);
  const lab = health(labs.current, labs.metric?.target_value ?? 0, true);
  const staffing = health(ppn.current, ppn.metric?.target_value ?? 4, true);
  const readmission = health(readm.current, readm.metric?.target_value ?? 0.12, true);
  const discharge = health(discharges.current, discharges.metric?.target_value ?? 5, true);
  const care = health(discharges.current, 5, true);

  const d = (id: string, h: ReturnType<typeof health>, latestAt: string | null, metrics: Record<string, string | boolean>, insight: string, alerts = offTarget(h)): Domain => ({
    domain_id: id, risk_score: h.risk, status: h.status, has_data: h.hasData, latest_at: latestAt, metrics, predictive_insight: insight, alerts_count: alerts,
  });

  return [
    d("ed", ed, wait.latestAt, { ...tiles("current_patients", "edPatients"), ...main("avg_wait_time", wait), ...tiles("lwbs", "lwbs") },
      wait.current && wait.current > 45
        ? `ED wait time is elevated at ${formatValue(wait.current, wait.metric?.unit)}. Throughput pressure is likely building and should be monitored.`
        : "ED flow is currently within a manageable range based on recent wait-time performance."),
    d("inpatient", inpatient, los.latestAt, { ...tiles("adt_velocity", "admissions"), ...main("avg_los", los), ...tiles("pending_transfers", "transfers") },
      los.current && los.current > 36
        ? `Average length of stay is ${formatValue(los.current, los.metric?.unit)}, indicating inpatient throughput friction.`
        : "Inpatient flow is stable with no major LOS pressure detected from the latest metric feed."),
    d("beds", beds, available.latestAt, { ...main("available_beds", available, false), ...tiles("cleaning_queue", "cleaningQueue"), ...tiles("dirty_turn_time", "turnTime") },
      available.current !== null && available.current < 10
        ? `Only ${formatValue(available.current, available.metric?.unit)} remain available, which raises bed shortage risk.`
        : "Bed availability is currently above the minimum operating buffer."),
    d("lab", lab, labs.latestAt, { ...tiles("avg_tat", "labTat"), ...tiles("pending_results", "pendingLabs"), ...main("critical_unread", labs) },
      labs.current && labs.current > 0
        ? `${Math.round(labs.current)} critical lab results remain unacknowledged and may need escalation.`
        : "No critical lab backlog is currently visible in the imported KPI layer.",
      labs.current && labs.current > 0 ? Math.round(labs.current) : 0),
    d("care", care, discharges.latestAt, { ...tiles("handoff_compliance", "handoff"), ...tiles("care_plan_updates", "carePlans"), ...tiles("escalations_open", "escalations") },
      discharges.current && discharges.current > 5
        ? "Care coordination may be lagging because discharge-related backlog is rising above target."
        : "Care coordination is stable based on current discharge pressure and escalation counts."),
    d("staffing", staffing, ppn.latestAt, { ...tiles("rn_coverage", "rnCoverage"), ...tiles("overtime_hours", "overtime"), ...tiles("open_shifts", "openShifts") },
      ppn.current && ppn.current > 4
        ? `Patients per nurse is ${formatValue(ppn.current, ppn.metric?.unit)}, suggesting staffing strain.`
        : "Staffing load is currently within the preferred operating range."),
    d("readmission", readmission, readm.latestAt, { ...main("risk_score_30d", readm), ...tiles("high_risk_patients", "highRisk"), ...tiles("interventions_active", "interventions") },
      readm.current && readm.current > 0.12
        ? `Readmission risk is above target at ${formatValue(readm.current, readm.metric?.unit)} and should be reviewed.`
        : "Readmission risk is currently within the expected threshold."),
    d("discharge", discharge, discharges.latestAt, { ...tiles("discharge_before_noon", "beforeNoon"), ...main("ready_waiting", discharges), ...tiles("avg_discharge_delay", "dischargeDelay") },
      discharges.current && discharges.current > 5
        ? `${Math.round(discharges.current)} patients are pending discharge completion, creating operational drag.`
        : "Discharge operations are moving within target levels."),
  ];
}

// ── Rules (same thresholds and wording as the manual check functions) ──────
type Rule = {
  workflow: string;
  domain: string;
  category: string;
  titlePrefix: string;
  threshold: number;
  icon: string;
  action: string;
  metricName: string;
  build: (d: Domain) => { title: string; body: string };
};

const RULES: Rule[] = [
  {
    workflow: "ed-surge-check", domain: "ed", category: "ed", titlePrefix: "ED Surge", threshold: 60,
    icon: "ri-hospital-line", action: "Activate ED surge protocol", metricName: "ED Wait Time",
    build: (d) => {
      const m = d.metrics as Record<string, string>;
      const known = (v: string | undefined) => (v && v !== "—" ? v : null);
      const census = known(m.current_patients);
      const lwbs = known(m.lwbs);
      const wait = known(m.avg_wait_time);
      const facts = [
        census && `Current census: ${census} patients.`,
        lwbs && `LWBS rate: ${lwbs}.`,
        wait && `Average wait: ${wait}.`,
      ].filter(Boolean).join(" ");
      return {
        title: census
          ? `ED Surge Alert: ${census} Patients — Risk ${d.risk_score}/100`
          : `ED Surge Alert: ${wait ? `Wait ${wait}` : "High ED load"} — Risk ${d.risk_score}/100`,
        body: `ED surge check (hourly) triggered. ${d.predictive_insight} ${facts} Recommend activating surge protocol and notifying charge nurse.`,
      };
    },
  },
  {
    workflow: "lab-escalation", domain: "lab", category: "lab", titlePrefix: "Lab Escalation:", threshold: 50,
    icon: "ri-test-tube-line", action: "Escalate to covering physician", metricName: "Critical Labs Unacknowledged",
    build: (d) => {
      const m = d.metrics as Record<string, string>;
      const n = parseInt(m.critical_unread ?? "0", 10) || 0;
      return {
        title: `Lab Escalation: ${n} Critical Result${n !== 1 ? "s" : ""} Require Immediate Attention`,
        body: `Lab escalation check (hourly) triggered. ${d.predictive_insight} Lab risk index: ${d.risk_score}/100. ` +
          `Avg TAT: ${m.avg_tat ?? "—"}. Pending results: ${m.pending_results ?? "—"}. Escalating to covering physician with patient context.`,
      };
    },
  },
  {
    workflow: "readmission-nav", domain: "readmission", category: "readmission", titlePrefix: "Readmission Prevention:", threshold: 55,
    icon: "ri-refresh-alert-line", action: "Assign care transition navigator", metricName: "Readmission Risk",
    build: (d) => {
      const m = d.metrics as Record<string, string>;
      const hr = m.high_risk_patients && m.high_risk_patients !== "—" ? m.high_risk_patients : null;
      return {
        title: hr ? `Readmission Prevention: ${hr} High-Risk Patients Identified` : `Readmission Prevention: Risk Index ${d.risk_score}/100`,
        body: `Readmission prevention check (hourly) triggered. ${d.predictive_insight} Risk index: ${d.risk_score}/100. ` +
          `Care transition navigators should be assigned to follow up on high-risk discharges.`,
      };
    },
  },
];

export type CpiAlert = {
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

export async function runCpiChecks(db: SupabaseClient) {
  const result = {
    organizations: 0, snapshots_saved: 0, checks_run: 0, skipped_stale: 0, skipped_disabled: 0,
    below_threshold: 0, already_open: 0, alerts_created: 0, details: [] as unknown[],
  };
  const created: CpiAlert[] = [];

  const { data: metricRows, error } = await db
    .from("metrics")
    .select("id, name, unit, current_value, target_value, organization_id")
    .in("name", ALL_NAMES);
  if (error) throw new Error(`cpi metrics: ${error.message}`);

  const byOrg = new Map<string, Metric[]>();
  for (const m of metricRows ?? []) {
    byOrg.set(m.organization_id, [...(byOrg.get(m.organization_id) ?? []), m as Metric]);
  }

  const now = Date.now();
  const freshSince = now - FRESH_HOURS * 3600_000;
  const repeatSince = new Date(now - REPEAT_HOURS * 3600_000).toISOString();

  for (const [orgId, metrics] of byOrg) {
    if (!metrics.some((m) => LIVE_METRICS.includes(m.name))) continue;
    result.organizations++;

    // Latest two readings per metric.
    const points = new Map<string, Array<{ value: number; timestamp: string }>>();
    for (const m of metrics) {
      const { data: pts } = await db
        .from("metric_data")
        .select("value, timestamp")
        .eq("metric_id", m.id)
        .order("timestamp", { ascending: false })
        .limit(2);
      points.set(m.id, (pts ?? []).map((p) => ({ value: Number(p.value), timestamp: p.timestamp })));
    }

    const domains = buildDomains(metrics, points);
    const live = domains.filter((d) => d.has_data);
    if (live.length) {
      const { error: snapErr } = await db.from("cpi_domain_snapshots").upsert(
        live.map((d) => ({
          organization_id: orgId,
          domain_id: d.domain_id,
          risk_score: Math.round(d.risk_score),
          status: d.status,
          metrics: d.metrics,
          predictive_insight: d.predictive_insight,
          alerts_count: d.alerts_count,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: "organization_id,domain_id" },
      );
      if (snapErr) throw new Error(`cpi snapshots: ${snapErr.message}`);
      result.snapshots_saved += live.length;
    }

    const { data: settings } = await db
      .from("cpi_workflow_settings")
      .select("workflow_id, enabled, runs_today")
      .eq("organization_id", orgId);
    const settingFor = new Map((settings ?? []).map((s) => [s.workflow_id, s]));

    for (const rule of RULES) {
      const domain = live.find((d) => d.domain_id === rule.domain);
      if (!domain) continue;
      const setting = settingFor.get(rule.workflow);
      if (setting && setting.enabled === false) { result.skipped_disabled++; continue; }
      if (!domain.latest_at || new Date(domain.latest_at).getTime() < freshSince) { result.skipped_stale++; continue; }

      result.checks_run++;
      await db
        .from("cpi_workflow_settings")
        .update({ runs_today: (setting?.runs_today ?? 0) + 1, last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("organization_id", orgId)
        .eq("workflow_id", rule.workflow);

      if (domain.risk_score < rule.threshold) { result.below_threshold++; continue; }

      const { data: open } = await db
        .from("cpi_feed")
        .select("id")
        .eq("organization_id", orgId)
        .eq("category", rule.category)
        .eq("acknowledged", false)
        .ilike("title", `${rule.titlePrefix}%`)
        .gte("created_at", repeatSince)
        .limit(1);
      if (open?.length) { result.already_open++; continue; }

      const { title, body } = rule.build(domain);
      const severity = domain.risk_score >= 75 ? "critical" : "warning";
      const { error: feedErr } = await db.from("cpi_feed").insert({
        organization_id: orgId, category: rule.category, severity, title, body,
        action_label: rule.action, icon: rule.icon, acknowledged: false,
      });
      if (feedErr) throw new Error(`cpi feed: ${feedErr.message}`);

      const metric = metrics.find((m) => m.name === rule.metricName);
      const alert = {
        organization_id: orgId,
        metric_id: metric?.id ?? null,
        title,
        message: title,
        description: body,
        severity: severity === "critical" ? "critical" as const : "high" as const,
        alert_type: "cpi_check",
        category: "clinical",
        status: "new" as const,
        is_read: false as const,
        auto_generated: true as const,
        actions: [rule.action, "Review the CPI Command Center", "Acknowledge and assign an owner"],
      };
      const { data: inserted, error: alertErr } = await db.from("alerts").insert(alert).select("id").single();
      if (alertErr) throw new Error(`cpi alert: ${alertErr.message}`);
      created.push({ ...alert, id: inserted.id });
      result.alerts_created++;
      result.details.push({ org: orgId, workflow: rule.workflow, risk: domain.risk_score });
    }
  }

  return { result, created };
}
