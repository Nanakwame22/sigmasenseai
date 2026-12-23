// Public health endpoint for uptime monitoring.
//
//   GET /functions/v1/ops-health  ->  200 {"ok":true,...}   everything healthy
//                                 ->  503 {"ok":false,...}  a check failed
//
// It reports only pass/fail and counts (no customer data). The checks live in
// the database function ss_ops_health(): the scheduler is running, no run is
// stuck, recent runs are not all failing, background calls succeed, and no
// cron job failed. A 503 here also means the database or this function could
// not be reached at all.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

Deno.serve(async () => {
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await db.rpc('ss_ops_health');
    if (error || !data) {
      return new Response(JSON.stringify({ ok: false, error: 'Database check failed' }), { status: 503, headers });
    }
    const body = data as { ok: boolean };
    return new Response(JSON.stringify(body), { status: body.ok ? 200 : 503, headers });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Health check crashed' }), { status: 503, headers });
  }
});
