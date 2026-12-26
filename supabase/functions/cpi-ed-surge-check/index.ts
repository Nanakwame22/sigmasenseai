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

  try {
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const parseMetricNumber = (value: string | undefined) => {
      if (!value) return 0;
      const parsed = Number.parseFloat(String(value).replace(/[^0-9.-]/g, ""));
      return Number.isFinite(parsed) ? parsed : 0;
    };

    // ── 0. Pause / resume ──────────────────────────────────────────────────
    // Saved on the same row the hourly scheduler reads, so pausing here also
    // stops the automatic checks. Manual checks still run either way.
    const body = await req.json().catch(() => ({}));
    const action = body?.action ?? "check";
    if (action === "enable" || action === "disable") {
      const { error: settingsErr } = await db("cpi_workflow_settings")
        .update({ enabled: action === "enable", updated_at: new Date().toISOString() })
        .eq("workflow_id", "ed-surge-check");
      if (settingsErr) throw settingsErr;
      if (action === "disable") {
        return new Response(
          JSON.stringify({
            success: true,
            enabled: false,
            alert_fired: false,
            message: "ED surge workflow paused. Hourly checks are off until you resume it.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // ── 1. Read live ED domain snapshot ────────────────────────────────────
    const { data: domain, error: domainErr } = await db("cpi_domain_snapshots")
      .select("risk_score, status, predictive_insight, metrics, alerts_count")
      .eq("domain_id", "ed")
      .maybeSingle();

    if (domainErr) throw domainErr;

    if (!domain) {
      return new Response(
        JSON.stringify({
          success: true,
          alert_fired: false,
          message: "No ED data for your organization yet. Map ED metrics (e.g. ED Wait Time) and open the CPI page to refresh it.",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const metrics = domain.metrics as Record<string, string>;
    const riskScore: number = domain.risk_score ?? 0;
    const currentPatients = metrics["current_patients"] ?? "—";
    const lwbs = metrics["lwbs"] ?? "—";
    const avgWait = metrics["avg_wait_time"] ?? "—";
    const currentDelta = metrics["current_patients_delta"] ?? "";
    const currentPatientsNum = parseMetricNumber(currentPatients);
    const lwbsNum = parseMetricNumber(lwbs);
    const avgWaitNum = parseMetricNumber(avgWait);

    // ── 2. Build prediction text from live data ────────────────────────────
    const predictionText = riskScore >= 70
      ? `Surge detected — ${currentPatients} patients in ED (${currentDelta}), LWBS ${lwbs}, avg wait ${avgWait}. ${domain.predictive_insight}`
      : riskScore >= 50
      ? `Elevated ED load — ${currentPatients} patients active, avg wait ${avgWait}. Monitoring surge indicators.`
      : `ED flow stable — ${currentPatients} patients, avg wait ${avgWait}. No surge predicted.`;

    // ── 3. Update cpi_models for ed-surge model ────────────────────────────
    const { data: modelRow } = await db("cpi_models")
      .select("id, run_count_today, accuracy, learn_count")
      .eq("model_key", "ed-surge")
      .maybeSingle();

    if (modelRow) {
      const learnBoost = Math.min(6, (modelRow.learn_count ?? 0) * 0.7);
      const pressureScore =
        riskScore * 0.5 +
        Math.min(currentPatientsNum, 120) * 0.18 +
        Math.min(avgWaitNum, 120) * 0.22 +
        Math.min(lwbsNum, 10) * 2.4;
      await db("cpi_models")
        .update({
          last_run_at: new Date().toISOString(),
          run_count_today: (modelRow.run_count_today ?? 0) + 1,
          predictions: predictionText,
          updated_at: new Date().toISOString(),
        })
        .eq("model_key", "ed-surge");
    }

    // ── 4. Update workflow settings ────────────────────────────────────────
    const { data: wfRow } = await db("cpi_workflow_settings")
      .select("runs_today")
      .eq("workflow_id", "ed-surge-check")
      .maybeSingle();

    await db("cpi_workflow_settings")
      .update({
        runs_today: (wfRow?.runs_today ?? 0) + 1,
        last_run_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("workflow_id", "ed-surge-check");

    // ── 5. Check surge trigger threshold ──────────────────────────────────
    const surgeThreshold = 60;
    if (riskScore < surgeThreshold) {
      return new Response(
        JSON.stringify({
          success: true,
          alert_fired: false,
          risk_score: riskScore,
          prediction: predictionText,
          message: `No surge alert — ED risk score ${riskScore}/100 is below threshold (${surgeThreshold}). Monitoring active.`,
          display_metrics: [
            { label: "Current Patients", value: currentPatients },
            { label: "LWBS Rate", value: lwbs },
            { label: "Avg Wait Time", value: avgWait },
          ],
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 6. Dedup — skip if unacknowledged ED surge alert exists < 60 min ──
    const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentAlerts, error: dedupeErr } = await db("cpi_feed")
      .select("id")
      .eq("category", "ed")
      .eq("acknowledged", false)
      .ilike("title", "ED Surge%")
      .gte("created_at", sixtyMinutesAgo);

    if (dedupeErr) throw dedupeErr;

    if (recentAlerts && recentAlerts.length > 0) {
      return new Response(
        JSON.stringify({
          success: true,
          alert_fired: false,
          risk_score: riskScore,
          prediction: predictionText,
          message: `ED surge alert already active in feed (within last 60 min). Will re-trigger after acknowledged.`,
          display_metrics: [
            { label: "Current Patients", value: currentPatients },
            { label: "LWBS Rate", value: lwbs },
            { label: "Avg Wait Time", value: avgWait },
          ],
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 7. Fire the surge alert ────────────────────────────────────────────
    const severity = riskScore >= 75 ? "critical" : "warning";
    // Leave out values the organization hasn't mapped instead of printing "—".
    const known = (v: string) => (v && v !== "—" ? v : null);
    const alertTitle = known(currentPatients)
      ? `ED Surge Alert: ${currentPatients} Patients — Risk ${riskScore}/100`
      : `ED Surge Alert: ${known(avgWait) ? `Wait ${avgWait}` : "High ED load"} — Risk ${riskScore}/100`;
    const facts = [
      known(currentPatients) && `Current census: ${currentPatients} patients${currentDelta ? ` (${currentDelta})` : ""}.`,
      known(lwbs) && `LWBS rate: ${lwbs}.`,
      known(avgWait) && `Average wait: ${avgWait}.`,
    ].filter(Boolean).join(" ");
    const alertBody =
      `ED surge prediction model triggered. ${domain.predictive_insight} ${facts} ` +
      `Recommend activating surge protocol and notifying charge nurse.`;

    const { data: newAlert, error: insertErr } = await db("cpi_feed")
      .insert({
        category: "ed",
        severity,
        title: alertTitle,
        body: alertBody,
        action_label: "Activate ED surge protocol",
        icon: "ri-hospital-line",
        acknowledged: false,
      })
      .select("id")
      .maybeSingle();

    if (insertErr) throw insertErr;

    // Bump alerts_count on ED domain snapshot
    await db("cpi_domain_snapshots")
      .update({
        alerts_count: (domain.alerts_count ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("domain_id", "ed");

    return new Response(
      JSON.stringify({
        success: true,
        alert_fired: true,
        alert_id: newAlert?.id,
        severity,
        risk_score: riskScore,
        prediction: predictionText,
        message: `Surge alert fired — ${known(currentPatients) ? `${currentPatients} patients in ED, ` : ""}risk score ${riskScore}/100. Surge protocol recommended.`,
        display_metrics: [
          { label: "Current Patients", value: currentPatients },
          { label: "LWBS Rate", value: lwbs },
          { label: "Avg Wait Time", value: avgWait },
        ],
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
