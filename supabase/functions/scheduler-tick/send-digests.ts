// Sends daily and weekly summary emails (run with the hourly steps).
//
// Daily: once per local day, from 8am in the workspace's timezone.
// Weekly: once per ISO week, from Monday 8am local.
// What was sent is recorded in alert_preferences.metadata, so nobody gets a
// summary twice. Without RESEND_API_KEY nothing is marked as sent, so the
// first summary goes out once email is configured.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { renderDigest, type DigestData, type DigestPeriod } from "./digest.ts";

const SEND_HOUR = 8;

export function localParts(tz: string, at = new Date()) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(at);
  } catch {
    return localParts("UTC", at);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")); // 0 = Monday
  return { date, hour: Number(get("hour")), weekday };
}

/** ISO week key like 2026-W52 for a local calendar date. */
export function isoWeek(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this week
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export async function sendDigests(db: SupabaseClient) {
  const result = { candidates: 0, due: 0, sent: 0, not_configured: 0, errors: 0 };
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const site = Deno.env.get("SITE_URL") || "https://www.sigmasenseai.com";

  const { data: prefs, error } = await db
    .from("alert_preferences")
    .select("id, user_id, organization_id, frequency, email_enabled, notification_email, metadata")
    .in("frequency", ["daily", "weekly"])
    .eq("email_enabled", true)
    .not("notification_email", "is", null);
  if (error) throw new Error(`digest prefs: ${error.message}`);
  if (!prefs?.length) return result;

  const orgIds = [...new Set(prefs.map((p) => p.organization_id))];
  const { data: orgs } = await db.from("organizations").select("id, timezone").in("id", orgIds);
  const tzFor = new Map((orgs ?? []).map((o) => [o.id, o.timezone || "UTC"]));
  const { data: members } = await db
    .from("user_organizations")
    .select("user_id, organization_id")
    .in("organization_id", orgIds)
    .eq("status", "active");
  const active = new Set((members ?? []).map((m) => `${m.organization_id}:${m.user_id}`));

  const cache = new Map<string, ReturnType<typeof renderDigest>>();

  for (const p of prefs) {
    if (!active.has(`${p.organization_id}:${p.user_id}`) || !p.notification_email) continue;
    result.candidates++;
    const period = p.frequency as DigestPeriod;
    const local = localParts(tzFor.get(p.organization_id) ?? "UTC");
    const key = period === "daily" ? local.date : isoWeek(local.date);
    const meta = (p.metadata ?? {}) as Record<string, unknown>;
    const lastKey = meta[`digest_${period}_last`];
    const due = lastKey !== key && (period === "daily"
      ? local.hour >= SEND_HOUR
      : local.weekday > 0 || local.hour >= SEND_HOUR);
    if (!due) continue;
    result.due++;

    if (!resendKey) { result.not_configured++; continue; }

    const cacheKey = `${p.organization_id}:${period}`;
    if (!cache.has(cacheKey)) {
      const { data, error: dErr } = await db.rpc("ss_digest_data", { p_org: p.organization_id, p_days: period === "weekly" ? 7 : 1 });
      if (dErr || !data) { result.errors++; continue; }
      const { data: agents } = await db.rpc("ss_digest_agents", { p_org: p.organization_id, p_days: period === "weekly" ? 7 : 1 });
      if (agents) (data as DigestData).agents = agents;
      cache.set(cacheKey, renderDigest(data as DigestData, period, site));
    }
    const email = cache.get(cacheKey)!;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "SigmaSense <alerts@sigmasenseai.com>", to: [p.notification_email], subject: email.subject, html: email.html, text: email.text }),
    }).catch(() => null);
    if (!res?.ok) { result.errors++; continue; }

    await db
      .from("alert_preferences")
      .update({ metadata: { ...meta, [`digest_${period}_last`]: key, digest_last_sent_at: new Date().toISOString() } })
      .eq("id", p.id);
    result.sent++;
  }

  return result;
}
