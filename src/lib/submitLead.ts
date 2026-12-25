// Sends a website form (contact or book-a-demo) to the submit-lead edge
// function, which stores it in website_leads and notifies the team.
import { supabase } from './supabase';

export type LeadForm = 'contact' | 'demo';

/**
 * `startedAt` is `performance.now()` when the form was shown. Returns null on
 * success, or a message to show the visitor.
 */
export async function submitLead(source: LeadForm, fields: Record<string, string>, startedAt: number): Promise<string | null> {
  const { error } = await supabase.functions.invoke('submit-lead', {
    // Time spent on the form, measured here so the server never compares clocks.
    body: { ...fields, source, fill_ms: Math.max(0, Math.round(performance.now() - startedAt)) },
  });
  if (!error) return null;
  // Non-2xx responses carry { error } from the function.
  const res = (error as { context?: Response }).context;
  if (res && typeof res.json === 'function') {
    try {
      const body = await res.json();
      if (body && typeof body.error === 'string') return body.error;
    } catch { /* not JSON */ }
  }
  return 'Could not send your request. Please check your connection and try again.';
}
