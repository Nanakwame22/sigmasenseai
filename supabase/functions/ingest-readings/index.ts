// Automatic data feed: POST readings with a workspace API key.
//
//   curl -X POST https://<project>.supabase.co/functions/v1/ingest-readings \
//     -H "x-api-key: ssk_..." -H "Content-Type: application/json" \
//     -d '{"readings":[{"metric":"ED Wait Time","value":42,"timestamp":"2026-12-23T08:00:00Z","unit":"min"}]}'
//
// Body: {"readings": [...]}, a bare list, or one reading. "timestamp" is
// optional (defaults to now). Readings attach to metrics with the same name;
// a reading already saved for the same metric and time is skipped, so
// retries are safe. ?dry_run=true checks a request without saving it.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MAX_READINGS = 5000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const apiKey =
    req.headers.get('x-api-key') ??
    (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!apiKey || !apiKey.startsWith('ssk_')) {
    return json({ error: 'Send your SigmaSense API key in the x-api-key header (it starts with ssk_).' }, 401);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'The body must be JSON.' }, 400);
  }
  const list: unknown[] = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { readings?: unknown }).readings)
      ? (body as { readings: unknown[] }).readings
      : body && typeof body === 'object'
        ? [body]
        : [];
  if (list.length === 0) return json({ error: 'Send at least one reading: {"metric": "...", "value": 42}.' }, 400);
  if (list.length > MAX_READINGS) return json({ error: `Send at most ${MAX_READINGS} readings per request.` }, 413);

  const now = new Date().toISOString();
  const rows: Array<{ metric: string; value: number; timestamp: string; unit?: string }> = [];
  const rejected: Array<{ index: number; reason: string }> = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') { rejected.push({ index, reason: 'not an object' }); return; }
    const r = item as Record<string, unknown>;
    const metric = typeof r.metric === 'string' ? r.metric.trim() : '';
    const value = typeof r.value === 'number' ? r.value : typeof r.value === 'string' ? Number(r.value.replace(/,/g, '')) : NaN;
    let timestamp = now;
    if (r.timestamp !== undefined && r.timestamp !== null && r.timestamp !== '') {
      const d = new Date(String(r.timestamp));
      if (Number.isNaN(d.getTime())) { rejected.push({ index, reason: 'timestamp is not a date' }); return; }
      timestamp = d.toISOString();
    }
    if (!metric) { rejected.push({ index, reason: 'metric name missing' }); return; }
    if (!Number.isFinite(value)) { rejected.push({ index, reason: 'value is not a number' }); return; }
    rows.push({ metric, value, timestamp, ...(typeof r.unit === 'string' && r.unit.trim() ? { unit: r.unit.trim() } : {}) });
  });

  if (rows.length === 0) return json({ error: 'No valid readings.', rejected: rejected.slice(0, 50) }, 400);

  const dryRun = new URL(req.url).searchParams.get('dry_run') === 'true';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('ss_ingest_readings', { p_key: apiKey, p_rows: rows, p_dry_run: dryRun });

  if (error) {
    const status =
      error.code === '28000' ? 401 :
      error.code === '42501' ? 403 :
      error.code === '22023' ? 400 :
      /read.?only|subscription/i.test(error.message) ? 402 : 500;
    return json({ error: status === 500 ? 'Could not save the readings. Try again.' : error.message }, status);
  }

  const result = data as Record<string, unknown>;
  return json({
    ok: true,
    dry_run: dryRun,
    readings_added: result.readings_added,
    readings_skipped_duplicate: result.readings_skipped,
    readings_rejected_future: result.readings_future,
    readings_rejected_invalid: rejected.length,
    metrics_created: result.metrics_created,
    rejected: rejected.slice(0, 50),
  }, rejected.length > 0 ? 207 : 200);
});
