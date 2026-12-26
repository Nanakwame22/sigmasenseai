// Workspace security settings, applied to edge functions.
//
// The database decides whether a member may use a workspace right now
// (public.ss_access_problems): a required second factor, password expiry and
// the IP allow-list. Two things make that work for requests that pass through
// an edge function:
//
//   * Functions that check membership with the service role call
//     orgAccessProblems() with the caller's real address, which only the edge
//     function sees.
//   * Functions that query the database as the user (row-level security) use
//     userClient(), which forwards the caller's address signed with a key only
//     the server holds. Without it the database would see Supabase's own
//     address and the allow-list would block every such request.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { accessMessage, bearer, claims, clientIp, signForward, tokenAal, type AccessProblem } from './accessCore.ts';

export { accessMessage, clientIp, type AccessProblem };

// Any service-role client (functions pin different supabase-js versions).
// deno-lint-ignore no-explicit-any
type Admin = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

/** What stops this user using this workspace from this request (empty: nothing). */
export async function orgAccessProblems(admin: Admin, orgId: string, userId: string, req: Request): Promise<AccessProblem[]> {
  const { data, error } = await admin.rpc('ss_access_problems', {
    p_org: orgId,
    p_user: userId,
    p_ip: clientIp(req),
    p_aal: tokenAal(bearer(req)),
  });
  if (error) throw error;
  return (data ?? []) as AccessProblem[];
}

/** Null when access is allowed, otherwise the message to send back (status 403). */
export async function accessDenied(admin: Admin, orgId: string, userId: string, req: Request): Promise<string | null> {
  return accessMessage(await orgAccessProblems(admin, orgId, userId, req));
}

// ---------------------------------------------------------------------------

let forwardKey: Promise<CryptoKey | null> | null = null;

function loadKey(admin: Admin): Promise<CryptoKey | null> {
  forwardKey ??= (async () => {
    const { data, error } = await admin.rpc('ss_ip_forward_key');
    if (error || typeof data !== 'string' || !data) {
      forwardKey = null; // try again next time
      return null;
    }
    return crypto.subtle.importKey('raw', new TextEncoder().encode(data), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  })();
  return forwardKey;
}

/**
 * A client that acts as the caller under row-level security and tells the
 * database the caller's real address. Headers are signed per request, so
 * long-running background work stays valid.
 */
export function userClient(admin: Admin, req: Request): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')!;
  const authHeader = req.headers.get('Authorization') ?? '';
  const ip = clientIp(req);
  // The database checks the token itself; a forged subject fails there, and
  // the signature is only honoured for the token's real user.
  const sub = claims(bearer(req)).sub;
  const userId = typeof sub === 'string' ? sub : null;
  const signedFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (ip && userId) {
      const key = await loadKey(admin);
      if (key) {
        headers.set('x-ss-client-ip', ip);
        headers.set('x-ss-ip-sig', await signForward(key, ip, userId));
      }
    }
    return fetch(input, { ...init, headers });
  };
  return createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authHeader }, fetch: signedFetch },
  });
}
