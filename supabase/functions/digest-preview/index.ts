// Shows a signed-in member exactly what their workspace's daily or weekly
// summary email looks like right now (same data and renderer the scheduler
// uses). Nothing is sent.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { renderDigest, type DigestData, type DigestPeriod } from "./digest.ts";
import { accessDenied } from '../_shared/orgAccess.ts';

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-organization-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } };
  const userId = userData?.user?.id;
  if (!userId) return json({ error: "Sign in required" }, 401);

  const body = await req.json().catch(() => ({}));
  const period: DigestPeriod = body?.period === "daily" ? "daily" : "weekly";
  const requestedOrg = body?.org_id ?? req.headers.get("x-organization-id");

  const { data: memberships } = await db
    .from("user_organizations")
    .select("organization_id, status, created_at")
    .eq("user_id", userId)
    .order("created_at");
  const active = (memberships ?? []).filter((m) => (m.status ?? "active") === "active").map((m) => m.organization_id as string);
  const orgId = requestedOrg && active.includes(requestedOrg) ? requestedOrg : requestedOrg ? null : active[0];
  if (!orgId) return json({ error: "You are not a member of this workspace" }, 403);
  const denied = await accessDenied(db, orgId, userId, req);
  if (denied) return json({ error: denied }, 403);

  const { data, error } = await db.rpc("ss_digest_data", { p_org: orgId, p_days: period === "weekly" ? 7 : 1 });
  if (error || !data) return json({ error: "Could not build the summary" }, 500);
  // Agent inbox activity; the summary still renders without it.
  const { data: agents } = await db.rpc("ss_digest_agents", { p_org: orgId, p_days: period === "weekly" ? 7 : 1 });
  if (agents) (data as DigestData).agents = agents;

  const site = Deno.env.get("SITE_URL") || "https://www.sigmasenseai.com";
  const rendered = renderDigest(data as DigestData, period, site);
  return json({ period, ...rendered });
});
