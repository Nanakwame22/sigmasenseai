// Receives the public website's contact and book-a-demo forms.
//
//   POST { source: 'contact' | 'demo', name | first_name + last_name, email,
//          company, ...optional fields, website (honeypot), fill_ms }
//
// Stores the request in website_leads (service role; the table has no API
// access) and, when RESEND_API_KEY and LEADS_NOTIFY_EMAIL are set, emails the
// team. Limits: 5 requests per IP and 3 per email address per hour. Bots that
// trip the honeypot get a normal "ok" so they don't retry.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { leadEmail, validateLead } from './validate.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const PER_IP_PER_HOUR = 5;
const PER_EMAIL_PER_HOUR = 3;

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const raw = await req.text();
    if (raw.length > 20_000) return json({ error: 'Request too large.' }, 413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid request.' }, 400); }

    const result = validateLead(body);
    if (!result.ok) {
      if ('spam' in result) return json({ ok: true });
      return json({ error: result.error }, 400);
    }
    const lead = result.lead;

    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);

    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const ip_hash = await sha256(`${Deno.env.get('LEADS_IP_SALT') ?? serviceKey.slice(-24)}:${ip}`);
    const since = new Date(Date.now() - 3600_000).toISOString();

    const [byIp, byEmail] = await Promise.all([
      admin.from('website_leads').select('id', { count: 'exact', head: true }).eq('ip_hash', ip_hash).gte('created_at', since),
      admin.from('website_leads').select('id', { count: 'exact', head: true }).ilike('email', lead.email).gte('created_at', since),
    ]);
    if (byIp.error || byEmail.error) throw byIp.error ?? byEmail.error;
    if ((byIp.count ?? 0) >= PER_IP_PER_HOUR || (byEmail.count ?? 0) >= PER_EMAIL_PER_HOUR) {
      return json({ error: 'Too many requests. Please try again in an hour, or email us directly.' }, 429);
    }

    const { data: row, error } = await admin.from('website_leads').insert({ ...lead, ip_hash }).select('id').single();
    if (error) throw error;

    // Notify the team. Failure here doesn't lose the lead; it is already stored.
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const notify = Deno.env.get('LEADS_NOTIFY_EMAIL');
    if (resendKey && notify) {
      const mail = leadEmail(lead);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: Deno.env.get('LEADS_FROM_EMAIL') ?? 'SigmaSense Website <alerts@sigmasenseai.com>',
          to: notify.split(',').map(s => s.trim()).filter(Boolean),
          reply_to: lead.email,
          ...mail,
        }),
      });
      if (res.ok) await admin.from('website_leads').update({ notified_at: new Date().toISOString() }).eq('id', row.id);
      else console.error('submit-lead: notification failed', res.status, await res.text());
    }

    return json({ ok: true });
  } catch (err) {
    console.error('submit-lead', err);
    return json({ error: 'Could not send your request. Please try again.' }, 500);
  }
});
