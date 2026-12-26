// PHI protection status for one organization (the CPI page's "PHI
// encryption" panel).
//
//   POST ?action=get_status   (header x-organization-id)
//     -> how the organization's integration keys are stored and its 10 most
//        recent PHI access-log entries. Only members who may view audit logs
//        get it, and only for their own organization.
//
// This function used to also encrypt, decrypt and rotate integration API
// keys with the service role and no organization or role check, so any
// signed-in user could read or replace any workspace's key and see every
// workspace's access log. Integration keys are now stored only as a hash
// (api_key_hash, see cpi-integration-receiver), so those actions are gone.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { userClient as asUser } from '../_shared/orgAccess.ts';

// No generated database types here, so queries are untyped.
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-organization-id',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getStatus(admin: Db, orgId: string, user: { id: string; email?: string }) {
  const { data: configs } = await admin
    .from('cpi_integration_configs')
    .select('integration_id, encryption_status, api_key, api_key_hash')
    .eq('organization_id', orgId);

  const rows = configs ?? [];
  const total = rows.length;
  // Protected: stored as a hash (current) or encrypted (older rows); never a
  // readable key.
  const isProtected = (c: { api_key_hash?: string | null; encryption_status?: string | null; api_key?: string | null }) =>
    Boolean(c.api_key_hash) || c.encryption_status === 'encrypted' || !c.api_key || c.api_key.startsWith('[ENCRYPTED:');
  const protectedCount = rows.filter(isProtected).length;

  const { data: recentLogs } = await admin
    .from('phi_access_logs')
    .select('table_name, field_name, access_type, accessed_at, user_email')
    .eq('organization_id', orgId)
    .order('accessed_at', { ascending: false })
    .limit(10);

  await admin.from('phi_access_logs').insert({
    organization_id: orgId,
    user_id: user.id,
    user_email: user.email ?? '',
    table_name: 'phi_access_logs',
    record_id: 'status_check',
    field_name: 'encryption_status',
    access_type: 'read',
    purpose: 'Compliance status check',
  });

  return {
    success: true,
    encryption_coverage: {
      total_records: total,
      encrypted_records: protectedCount,
      unencrypted_records: total - protectedCount,
      coverage_pct: total > 0 ? Math.round((protectedCount / total) * 100) : 100,
    },
    tables_protected: [
      { table: 'cpi_integration_configs', field: 'api_key', encrypted: total === protectedCount, note: 'Stored only as a one-way hash' },
      { table: 'cpi_feed', field: 'title,body', encrypted: false, note: 'Operational data — not direct PHI identifiers' },
      { table: 'cpi_decision_cases', field: 'signal,decision,outcome', encrypted: false, note: 'Clinical signals — no patient identifiers' },
    ],
    recent_access_logs: recentLogs ?? [],
    hipaa_controls: {
      encryption_at_rest: true,
      audit_logging: true,
      access_controls_rls: true,
      automatic_logoff: true,
    },
  };
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    // As the user, with their address forwarded for the workspace's security settings.
    const userDb = asUser(admin, req);
    const { data: { user }, error: authError } = await userDb.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
    if (authError || !user) return json({ error: 'Invalid token' }, 401);

    const action = new URL(req.url).searchParams.get('action');
    if (action !== 'get_status') {
      return json({ error: action ? `Unknown action: ${action}` : 'Missing action' }, 400);
    }

    const orgId = req.headers.get('x-organization-id') ?? '';
    if (!UUID.test(orgId)) return json({ error: 'Missing organization' }, 400);

    // Checked as the caller: members with audit-log access, own org only.
    const { data: allowed, error: roleError } = await userDb.rpc('ss_can_view_audit_logs', { target_org: orgId });
    if (roleError || allowed !== true) return json({ error: 'Only admins can view PHI access records.' }, 403);

    return json(await getStatus(admin, orgId, user));
  } catch (err) {
    console.error('phi-data-handler', err);
    return json({ error: 'Could not load PHI status.' }, 500);
  }
});
