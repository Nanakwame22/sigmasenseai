// Live data sources are fetched on the server (fetch-source function): the
// browser can't call most APIs directly, and must not hold their credentials.
import { supabase } from '../lib/supabase';

export interface SourcePreview {
  total: number;
  format: 'json' | 'csv';
  truncated: boolean;
  columns: string[];
  preview: Record<string, unknown>[];
}

export interface DraftSource {
  base_url: string;
  http_method: 'GET' | 'POST';
  format: 'auto' | 'json' | 'csv';
  json_path: string;
  auth_type: string;
  auth_key_name: string;
}

async function call(body: Record<string, unknown>, fallback: string): Promise<SourcePreview> {
  const { data, error } = await supabase.functions.invoke('fetch-source', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let message = fallback;
    if (ctx && typeof ctx.json === 'function') {
      try { message = (await ctx.json())?.error ?? message; } catch { /* not JSON */ }
    }
    throw new Error(message);
  }
  return data as SourcePreview;
}

/** Tries a source before saving it. The credentials are used once, not stored. */
export const testSource = (organizationId: string, config: DraftSource, secret: { auth_key_value: string; custom_headers: Array<{ key: string; value: string }> }) =>
  call({ action: 'test', organization_id: organizationId, config, secret }, 'Could not reach the source.');

/** Fetches a saved source with its stored credentials and saves the records on it. */
export const syncSource = (sourceId: string) => call({ action: 'sync', source_id: sourceId }, 'Could not sync the source.');
