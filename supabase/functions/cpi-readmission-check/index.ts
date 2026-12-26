import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { accessDenied } from '../_shared/orgAccess.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-organization-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const parseMetricNumber = (value: string | undefined) => {
      if (!value) return 0;
      const parsed = Number.parseFloat(String(value).replace(/[^0-9.-]/g, ""));
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

  // ── Caller and organization ────────────────────────────────────────────
  // Every read and write below is limited to the caller's organization.
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData } = jwt ? await supabase.auth.getUser(jwt) : { data: { user: null } };
  const userId = userData?.user?.id;
  if (!userId) {
    return new Response(JSON.stringify({ success: false, error: "Sign in required." }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const requestedOrg = req.headers.get("x-organization-id");
  const { data: memberships } = await supabase
    .from("user_organizations")
    .select("organization_id, status, created_at")
    .eq("user_id", userId)
    .order("created_at");
  const activeOrgs = (memberships ?? []).filter((m) => (m.status ?? "active") === "active").map((m) => m.organization_id as string);
  const orgId = requestedOrg && activeOrgs.includes(requestedOrg) ? requestedOrg : activeOrgs[0];
  if (!orgId) {
    return new Response(JSON.stringify({ success: false, error: "No organization found for this user." }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const denied = await accessDenied(supabase, orgId, userId, req);
  if (denied) {
    return new Response(JSON.stringify({ success: false, error: denied }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  // deno-lint-ignore no-explicit-any
  const db = (table: string): any => ({
    select: (columns: string, options?: Record<string, unknown>) =>
      supabase.from(table).select(columns, options).eq("organization_id", orgId),
    update: (values: Record<string, unknown>) => supabase.from(table).update(values).eq("organization_id", orgId),
    insert: (values: Record<string, unknown>) => supabase.from(table).insert({ ...values, organization_id: orgId }),
  });

    const body = await req.json();
    const action: "enable" | "disable" | "check" | "model_check" = body.action ?? "check";

    // ── 1. Update workflow enabled state if action is enable/disable ────────
    if (action === "enable" || action === "disable") {
      const { error: settingsErr } = await db("cpi_workflow_settings")
        .update({
          enabled: action === "enable",
          updated_at: new Date().toISOString(),
        })
        .eq("workflow_id", "readmission-nav");

      if (settingsErr) throw settingsErr;
    }

    if (action === "disable") {
      return new Response(
        JSON.stringify({ success: true, enabled: false, alert_fired: false, message: "Readmission Prevention workflow disabled." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 2. Read current readmission domain snapshot ─────────────────────────
    const { data: domain, error: domainErr } = await db("cpi_domain_snapshots")
      .select("risk_score, status, predictive_insight, metrics, alerts_count")
      .eq("domain_id", "readmission")
      .maybeSingle();

    if (domainErr) throw domainErr;

    if (!domain) {
      return new Response(
        JSON.stringify({ success: true, enabled: true, alert_fired: false, message: "No readmission data for your organization yet. Map readmission metrics and open the CPI page to refresh it." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const metrics = domain.metrics as Record<string, string>;
    const rawHighRisk = metrics["high_risk_patients"];
    const hasHighRiskCount = Boolean(rawHighRisk) && rawHighRisk !== "—";
    const highRiskPatients = hasHighRiskCount ? rawHighRisk : "—";
    const riskScore30d = metrics["risk_score_30d"] ?? "—";
    const interventionsActive = metrics["interventions_active"] ?? "—";
    const riskScore: number = domain.risk_score ?? 0;
    const highRiskPatientsNum = parseMetricNumber(highRiskPatients);
    const riskScore30dNum = parseMetricNumber(riskScore30d);
    const interventionsActiveNum = parseMetricNumber(interventionsActive);

    // ── 3. Build prediction text from live data ────────────────────────────
    const predictionText = hasHighRiskCount
      ? `${highRiskPatients} high-risk patients; 30-day readmission risk ${riskScore30d}.`
      : `30-day readmission risk ${riskScore30d} (no high-risk patient count is mapped).`;
    const alertTitleText = hasHighRiskCount
      ? `Readmission Prevention: ${highRiskPatients} High-Risk Patients Identified`
      : `Readmission Prevention: Risk Index ${riskScore}/100`;

    // ── 4. model_check: update cpi_models and return result, bypass enabled ─
    if (action === "model_check") {
      const { data: modelRow } = await db("cpi_models")
        .select("id, run_count_today, accuracy, learn_count")
        .eq("model_key", "readmission")
        .maybeSingle();

      if (modelRow) {
        const learnBoost = Math.min(6, (modelRow.learn_count ?? 0) * 0.7);
        const preventionCoverage = Math.min(interventionsActiveNum, Math.max(highRiskPatientsNum, 1));
        const coverageRatio = highRiskPatientsNum > 0 ? preventionCoverage / highRiskPatientsNum : 0;
        const pressureScore =
          riskScore * 0.55 +
          Math.min(highRiskPatientsNum, 25) * 1.2 +
          Math.min(riskScore30dNum, 100) * 0.08 +
          coverageRatio * 14;
        await db("cpi_models")
          .update({
            last_run_at: new Date().toISOString(),
            run_count_today: (modelRow.run_count_today ?? 0) + 1,
            predictions: predictionText,
            updated_at: new Date().toISOString(),
          })
          .eq("model_key", "readmission");
      }

      const alertThreshold = 55;
      const shouldAlert = riskScore >= alertThreshold;
      let alertFired = false;
      let alertSeverity: string | undefined;

      if (shouldAlert) {
        // Dedup — skip if similar alert exists < 60 min
        const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const { data: recent } = await db("cpi_feed")
          .select("id")
          .eq("category", "readmission")
          .eq("acknowledged", false)
          .ilike("title", "Readmission Prevention:%")
          .gte("created_at", sixtyMinutesAgo);

        if (!recent || recent.length === 0) {
          alertSeverity = riskScore >= 75 ? "critical" : "warning";
          await db("cpi_feed").insert({
            category: "readmission",
            severity: alertSeverity,
            title: alertTitleText,
            body: `${domain.predictive_insight} Risk index: ${riskScore}/100. 30-day risk score: ${riskScore30d}. Active interventions: ${interventionsActive}. Care transition navigators should be assigned immediately.`,
            action_label: "Assign care transition navigator",
            icon: "ri-refresh-alert-line",
            acknowledged: false,
          });
          await db("cpi_domain_snapshots")
            .update({ alerts_count: (domain.alerts_count ?? 0) + 1, updated_at: new Date().toISOString() })
            .eq("domain_id", "readmission");
          alertFired = true;
        }
      }

      return new Response(
        JSON.stringify({
          success: true,
          alert_fired: alertFired,
          severity: alertSeverity,
          risk_score: riskScore,
          prediction: predictionText,
          message: alertFired
            ? `Alert fired — readmission risk ${riskScore}/100. Navigator assignment recommended.`
            : shouldAlert
            ? `Risk elevated (${riskScore}/100) — alert already active in feed.`
            : `Risk score ${riskScore}/100 is below the alert threshold (${alertThreshold}).`,
          display_metrics: [
            { label: "High-Risk Patients", value: String(highRiskPatients) },
            { label: "30-Day Risk Score", value: riskScore30d },
            { label: "Active Interventions", value: interventionsActive },
          ],
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 5. Standard check — respects workflow enabled state ────────────────
    const { data: settings, error: settingsReadErr } = await db("cpi_workflow_settings")
      .select("enabled, runs_today")
      .eq("workflow_id", "readmission-nav")
      .maybeSingle();

    if (settingsReadErr) throw settingsReadErr;

    if (!settings?.enabled) {
      return new Response(
        JSON.stringify({ success: true, enabled: false, alert_fired: false, message: "Workflow is disabled. Enable it first to activate monitoring." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (domain.risk_score < 55) {
      return new Response(
        JSON.stringify({
          success: true, enabled: true, alert_fired: false,
          message: `Risk score ${domain.risk_score}/100 is below threshold (55). No alert triggered — monitoring active.`,
          risk_score: domain.risk_score,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentAlerts, error: dedupeErr } = await db("cpi_feed")
      .select("id")
      .eq("category", "readmission")
      .eq("acknowledged", false)
      .ilike("title", "Readmission Prevention:%")
      .gte("created_at", sixtyMinutesAgo);

    if (dedupeErr) throw dedupeErr;

    if (recentAlerts && recentAlerts.length > 0) {
      return new Response(
        JSON.stringify({
          success: true, enabled: true, alert_fired: false,
          message: "Alert already exists in feed (within last 60 min). Monitoring active — will re-trigger after acknowledged.",
          risk_score: domain.risk_score,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const severity = domain.risk_score >= 75 ? "critical" : "warning";
    const alertTitle = alertTitleText;
    const alertBody =
      `Readmission prevention workflow triggered automatically. ${domain.predictive_insight} ` +
      `Risk index: ${domain.risk_score}/100. Care transition navigators should be assigned ` +
      `to follow up on high-risk discharges.`;

    const { data: newAlert, error: insertErr } = await db("cpi_feed")
      .insert({
        category: "readmission",
        severity,
        title: alertTitle,
        body: alertBody,
        action_label: "Assign care transition navigator",
        icon: "ri-refresh-alert-line",
        acknowledged: false,
      })
      .select("id")
      .maybeSingle();

    if (insertErr) throw insertErr;

    await db("cpi_workflow_settings")
      .update({
        runs_today: (settings.runs_today ?? 0) + 1,
        last_run_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("workflow_id", "readmission-nav");

    await db("cpi_domain_snapshots")
      .update({ alerts_count: (domain.alerts_count ?? 0) + 1, updated_at: new Date().toISOString() })
      .eq("domain_id", "readmission");

    return new Response(
      JSON.stringify({
        success: true, enabled: true, alert_fired: true, alert_id: newAlert?.id, severity,
        message: `Alert inserted — readmission risk ${domain.risk_score}/100. Care transition navigator assignment workflow active.`,
        risk_score: domain.risk_score,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
