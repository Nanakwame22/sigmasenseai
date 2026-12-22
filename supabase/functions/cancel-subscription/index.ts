import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import {
  corsHeaders, errorResponse, getOrgSubscription, HttpError, json, readBody, requireBillingAdmin, stripeKey,
} from './billing.ts';

// Body: { org_id?: string, resume?: boolean }
// Cancels at the end of the paid period, or with resume: true undoes that.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await readBody(req);
    const { orgId, admin } = await requireBillingAdmin(req, body.org_id);

    const sub = await getOrgSubscription(admin, orgId);
    if (!sub?.stripe_subscription_id) throw new HttpError(404, 'This organization has no subscription');

    const stripe = new Stripe(stripeKey(), { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });
    const current = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
    if (current.customer !== sub.stripe_customer_id) throw new HttpError(409, 'Subscription does not match this organization');

    const cancel = body.resume !== true;
    const updated = await stripe.subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: cancel });

    const { error } = await admin
      .from('subscriptions')
      .update({ cancel_at_period_end: updated.cancel_at_period_end, updated_at: new Date().toISOString() })
      .eq('org_id', orgId);
    if (error) throw error;

    return json({
      success: true,
      cancel_at_period_end: updated.cancel_at_period_end,
      current_period_end: new Date(updated.current_period_end * 1000).toISOString(),
    });
  } catch (error) {
    return errorResponse(error, 'cancel-subscription');
  }
});
