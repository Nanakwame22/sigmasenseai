// Shared billing guard. An identical copy sits next to each Stripe function
// (deploys upload one folder at a time), so edit them together.
import { createClient, SupabaseClient, User } from 'https://esm.sh/@supabase/supabase-js@2.39.7';
import { accessDenied } from '../_shared/orgAccess.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function errorResponse(error: unknown, label: string): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error(`${label}:`, error);
  return json({ error: 'Billing request failed. Please try again.' }, 500);
}

const BILLING_ROLES = ['owner', 'admin'];

export interface BillingContext {
  user: User;
  orgId: string;
  admin: SupabaseClient;
}

/**
 * Confirms the caller is a signed-in, active owner/admin of the organization.
 * The organization comes from the caller's own memberships, never from a
 * Stripe ID in the request body. `requestedOrgId` only picks between orgs
 * the caller already belongs to.
 */
export async function requireBillingAdmin(req: Request, requestedOrgId?: unknown): Promise<BillingContext> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Sign in to manage billing');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) throw new HttpError(401, 'Sign in to manage billing');

  const { data: memberships, error } = await admin
    .from('user_organizations')
    .select('organization_id, role')
    .eq('user_id', user.id)
    .eq('status', 'active');
  if (error) throw error;

  const rows = memberships ?? [];
  let membership;
  if (typeof requestedOrgId === 'string' && requestedOrgId) {
    membership = rows.find((m) => m.organization_id === requestedOrgId);
    if (!membership) throw new HttpError(403, 'You are not a member of this organization');
  } else if (rows.length === 1) {
    membership = rows[0];
  } else if (rows.length === 0) {
    throw new HttpError(403, 'You are not a member of any organization');
  } else {
    throw new HttpError(400, 'org_id is required when you belong to several organizations');
  }

  if (!BILLING_ROLES.includes(membership.role)) {
    throw new HttpError(403, 'Only organization admins can manage billing');
  }
  const denied = await accessDenied(admin, membership.organization_id, user.id, req);
  if (denied) throw new HttpError(403, denied);

  return { user, orgId: membership.organization_id, admin };
}

export interface SubscriptionRow {
  org_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  plan: string;
  status: string;
  billing_period: string;
  cancel_at_period_end: boolean | null;
}

export async function getOrgSubscription(admin: SupabaseClient, orgId: string): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from('subscriptions')
    .select('org_id, stripe_customer_id, stripe_subscription_id, plan, status, billing_period, cancel_at_period_end')
    .eq('org_id', orgId)
    .maybeSingle();
  if (error) throw error;
  return data as SubscriptionRow | null;
}

export const PLANS = ['starter', 'professional'] as const;
export const PERIODS = ['monthly', 'annual'] as const;

/** Real Stripe price IDs come from Edge Function secrets, e.g. STRIPE_STARTER_MONTHLY_PRICE_ID. */
export function priceIdFor(plan: string, period: string): string {
  if (!(PLANS as readonly string[]).includes(plan)) throw new HttpError(400, 'Plan must be starter or professional');
  if (!(PERIODS as readonly string[]).includes(period)) throw new HttpError(400, 'Billing period must be monthly or annual');
  const name = `STRIPE_${plan.toUpperCase()}_${period.toUpperCase()}_PRICE_ID`;
  const id = Deno.env.get(name);
  if (!id) {
    console.error(`Missing secret ${name}`);
    throw new HttpError(503, 'This plan is not available yet');
  }
  return id;
}

export function stripeKey(): string {
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  if (!key) {
    console.error('Missing secret STRIPE_SECRET_KEY');
    throw new HttpError(503, 'Billing is not set up yet');
  }
  return key;
}

/** Where Stripe sends people back to: APP_URL if set, else the calling page's origin. */
export function appUrl(req: Request): string {
  const configured = Deno.env.get('APP_URL');
  const raw = configured || req.headers.get('origin') || '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('insecure');
    return url.origin;
  } catch {
    throw new HttpError(400, 'Could not work out where to return after billing');
  }
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}
