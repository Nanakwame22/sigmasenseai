// Live data sources, fetched on the server for the connection screen.
//
//   POST {"action":"test","organization_id":"…","config":{…},"secret":{…}}
//     Tries a source before it is saved. The secret is used for this one
//     request and never stored. Returns a preview.
//   POST {"action":"sync","source_id":"…"}
//     Fetches a saved source with its stored credentials and saves the
//     records on the source (like a fresh file upload). Returns a preview.
//
// Browsers can't call most APIs directly (CORS), and they shouldn't hold the
// credentials, which live in data_source_secrets where only the server can
// read them. Every fetch goes through the shared safe fetch: public https
// addresses only, checked on every redirect, with time and size limits.
// Signed-in members of the workspace only.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { fetchSourceRecords, SourceError, type SourceConfig, type SourceSecret } from '../_shared/sourceFetch.ts';
import { userClient } from '../_shared/orgAccess.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PREVIEW_ROWS = 20;
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : undefined);

function cleanConfig(c: Record<string, unknown>): SourceConfig {
  return {
    base_url: str(c.base_url),
    http_method: str(c.http_method, 10),
    format: str(c.format, 10),
    json_path: str(c.json_path, 200),
    auth_type: str(c.auth_type, 20),
    auth_key_name: str(c.auth_key_name, 200),
  };
}

function cleanSecret(s: Record<string, unknown> | null | undefined): SourceSecret | null {
  if (!s) return null;
  const headers = Array.isArray(s.custom_headers)
    ? s.custom_headers.slice(0, 20).map((h) => ({ key: str((h as Record<string, unknown>)?.key, 100) ?? '', value: str((h as Record<string, unknown>)?.value, 2000) ?? '' }))
    : [];
  return { auth_key_value: str(s.auth_key_value) ?? null, custom_headers: headers };
}

// Columns from every row (wide sources add columns over time, e.g. a measure
// first reported years later), and preview rows from both ends.
const allColumns = (records: Record<string, unknown>[]) => [...new Set(records.flatMap((r) => Object.keys(r)))].slice(0, 500);
const previewRows = (records: Record<string, unknown>[]) =>
  records.length <= PREVIEW_ROWS ? records : [...records.slice(0, PREVIEW_ROWS / 2), ...records.slice(-PREVIEW_ROWS / 2)];

const summary = (records: Record<string, unknown>[], total: number, format: string, truncated: boolean) => ({
  total,
  format,
  truncated,
  columns: allColumns(records),
  preview: previewRows(records),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const authHeader = req.headers.get('Authorization') ?? '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // As the user, with their address forwarded for the workspace's security settings.
  const userDb = userClient(admin, req);
  const { data: { user } } = jwt ? await userDb.auth.getUser(jwt) : { data: { user: null } };
  if (!user) return json({ error: 'Sign in to connect data sources.' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'The body must be JSON.' }, 400); }

  try {
    if (body.action === 'test') {
      const orgId = str(body.organization_id, 64);
      if (!orgId) return json({ error: 'Missing organization.' }, 400);
      const { data: member } = await userDb.from('user_organizations').select('organization_id')
        .eq('organization_id', orgId).eq('user_id', user.id).maybeSingle();
      if (!member) return json({ error: 'You are not a member of this workspace.' }, 403);
      const config = cleanConfig((body.config ?? {}) as Record<string, unknown>);
      const secret = cleanSecret(body.secret as Record<string, unknown> | undefined);
      const r = await fetchSourceRecords(config, secret);
      return json(summary(r.records, r.total, r.format, r.truncated));
    }

    if (body.action === 'sync') {
      const sourceId = str(body.source_id, 64);
      if (!sourceId) return json({ error: 'Missing source.' }, 400);
      // Row-level security decides whether this member may see the source.
      const { data: source } = await userDb.from('data_sources')
        .select('id, organization_id, type, connection_config').eq('id', sourceId).maybeSingle();
      if (!source) return json({ error: 'Data source not found.' }, 404);
      const cfg = (source.connection_config ?? {}) as Record<string, unknown>;
      if (source.type !== 'api' || !cfg.base_url || cfg.managed_connector) return json({ error: 'This source has no web address to sync from.' }, 400);
      const { data: secret } = await admin.from('data_source_secrets')
        .select('auth_key_value, custom_headers').eq('source_id', source.id).maybeSingle();
      const r = await fetchSourceRecords(cleanConfig(cfg), (secret ?? null) as SourceSecret | null);
      const now = new Date().toISOString();
      const { error } = await admin.from('data_sources').update({
        file_data: r.records,
        records_count: r.total,
        last_sync: now,
        status: 'active',
        error_message: null,
        connection_config: { ...cfg, current_columns: allColumns(r.records), last_schema_check: now },
      }).eq('id', source.id).eq('organization_id', source.organization_id);
      if (error) return json({ error: 'Fetched the data but could not save it.' }, 500);
      return json(summary(r.records, r.total, r.format, r.truncated));
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    if (e instanceof SourceError) return json({ error: e.message }, 422);
    console.error('fetch-source', e);
    return json({ error: 'Something went wrong while fetching the source.' }, 500);
  }
});
