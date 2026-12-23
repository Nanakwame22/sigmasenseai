// Sends queued webhook deliveries (webhook_deliveries), called every minute
// by pg_cron and right away by "Send test". Each request is signed:
//
//   X-SigmaSense-Signature: v1=<hex HMAC-SHA256 of "<timestamp>.<body>" with the webhook secret>
//   X-SigmaSense-Timestamp: <unix seconds>
//
// so a receiver can check it came from SigmaSense and is recent. A failed
// delivery is retried after 1, 5, 30, 120 and 360 minutes, up to the
// webhook's retry count, then marked failed. Every attempt is logged in
// webhook_logs.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BACKOFF_MINUTES = [1, 5, 30, 120, 360];
const BATCH = 10;

type Delivery = {
  id: string;
  organization_id: string;
  webhook_id: string;
  event: string;
  payload: Record<string, unknown>;
  attempts: number;
};
type Hook = { id: string; url: string; secret: string | null; status: string; is_active: boolean | null; retry_count: number; timeout: number };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only public HTTPS addresses: no internal or loopback hosts. */
function urlProblem(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return 'URL is not valid'; }
  if (u.protocol !== 'https:') return 'URL must use https://';
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return 'URL points to an internal host';
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return 'URL points to a private network address';
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return 'URL points to a private network address';
  return null;
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = req.headers.get('x-scheduler-token') ?? '';
  const { data: ok } = token ? await db.rpc('ss_scheduler_token_ok', { token }) : { data: false };
  if (!ok) return json({ error: 'Not allowed' }, 401);

  const { data: claimed, error } = await db.rpc('ss_claim_webhook_deliveries', { p_limit: 50 });
  if (error) return json({ error: error.message }, 500);
  const deliveries = (claimed ?? []) as Delivery[];
  if (deliveries.length === 0) return json({ sent: 0, failed: 0, retrying: 0 });

  const hookIds = [...new Set(deliveries.map((d) => d.webhook_id))];
  const { data: hooks } = await db.from('webhooks').select('id, url, secret, status, is_active, retry_count, timeout').in('id', hookIds);
  const hookById = new Map(((hooks ?? []) as Hook[]).map((h) => [h.id, h]));
  const summary = { sent: 0, failed: 0, retrying: 0 };

  const deliver = async (d: Delivery) => {
    const hook = hookById.get(d.webhook_id);
    const attempt = d.attempts + 1;
    const maxAttempts = Math.max(1, (hook?.retry_count ?? 3) + 1);
    const finish = async (success: boolean, info: { status?: number; body?: string; ms?: number; error?: string }, permanent = false) => {
      await db.from('webhook_logs').insert({
        webhook_id: d.webhook_id,
        event_type: d.event,
        status: success ? 'success' : 'failed',
        request_payload: { ...d.payload, delivery_id: d.id, attempt },
        response_payload: info.status !== undefined ? { status: info.status, body: info.body ?? '' } : null,
        response_time_ms: info.ms ?? null,
        error_message: info.error ?? null,
      });
      if (success) {
        summary.sent++;
        await db.from('webhook_deliveries').update({ status: 'sent', attempts: attempt, delivered_at: new Date().toISOString(), last_error: null }).eq('id', d.id);
      } else if (permanent || attempt >= maxAttempts) {
        summary.failed++;
        await db.from('webhook_deliveries').update({ status: 'failed', attempts: attempt, last_error: info.error ?? `HTTP ${info.status}` }).eq('id', d.id);
      } else {
        summary.retrying++;
        const wait = BACKOFF_MINUTES[Math.min(attempt - 1, BACKOFF_MINUTES.length - 1)];
        await db.from('webhook_deliveries').update({
          attempts: attempt,
          next_attempt_at: new Date(Date.now() + wait * 60_000).toISOString(),
          last_error: info.error ?? `HTTP ${info.status}`,
        }).eq('id', d.id);
      }
      await db.from('webhooks').update({ last_triggered_at: new Date().toISOString() }).eq('id', d.webhook_id);
    };

    if (!hook || hook.status !== 'active' || hook.is_active === false) {
      return finish(false, { error: 'Webhook is paused or deleted' }, true);
    }
    const problem = urlProblem(hook.url);
    if (problem) return finish(false, { error: problem }, true);

    const body = JSON.stringify({ id: d.id, ...d.payload });
    const ts = Math.floor(Date.now() / 1000).toString();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'SigmaSense-Webhooks/1.0',
      'X-SigmaSense-Event': d.event,
      'X-SigmaSense-Delivery': d.id,
      'X-SigmaSense-Timestamp': ts,
    };
    if (hook.secret) headers['X-SigmaSense-Signature'] = `v1=${await hmacHex(hook.secret, `${ts}.${body}`)}`;

    const started = Date.now();
    try {
      const res = await fetch(hook.url, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.min(Math.max(hook.timeout || 10, 1), 30) * 1000),
      });
      const text = (await res.text().catch(() => '')).slice(0, 1000);
      const ms = Date.now() - started;
      return finish(res.status >= 200 && res.status < 300, { status: res.status, body: text, ms, error: res.ok ? undefined : `HTTP ${res.status}` });
    } catch (e) {
      const ms = Date.now() - started;
      const msg = e instanceof Error && e.name === 'TimeoutError' ? 'Timed out' : e instanceof Error ? e.message : String(e);
      return finish(false, { ms, error: msg.slice(0, 300) });
    }
  };

  for (let i = 0; i < deliveries.length; i += BATCH) {
    await Promise.all(deliveries.slice(i, i + BATCH).map(deliver));
  }
  return json(summary);
});
