import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import {
  corsHeaders, errorResponse, getOrgSubscription, HttpError, json, readBody, priceIdFor, requireBillingAdmin, stripeKey,
} from './billing.ts';

// Body: { org_id?: string, plan?: 'starter'|'professional', billing_period?: 'monthly'|'annual' }
// Either field may be left out to keep its current value.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await readBody(req);
    const { orgId, admin } = await requireBillingAdmin(req, body.org_id);

    const sub = await getOrgSubscription(admin, orgId);
    if (!sub?.stripe_subscription_id) throw new HttpError(404, 'This organization has no subscription');

    const plan = typeof body.plan === 'string' ? body.plan : sub.plan;
    // Older callers sent billingPeriod.
    const rawPeriod = body.billing_period ?? body.billingPeriod;
    const period = typeof rawPeriod === 'string' ? rawPeriod : sub.billing_period;
    if (plan === sub.plan && period === sub.billing_period) {
      throw new HttpError(400, 'That is already the current plan');
    }
    const priceId = priceIdFor(plan, period);

    const stripe = new Stripe(stripeKey(), { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });
    const current = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
    if (current.customer !== sub.stripe_customer_id) throw new HttpError(409, 'Subscription does not match this organization');
    const item = current.items.data[0];
    if (!item) throw new HttpError(409, 'Subscription has no plan item');

    const updated = await stripe.subscriptions.update(sub.stripe_subscription_id, {
      items: [{ id: item.id, price: priceId }],
      proration_behavior: 'create_prorations',
      metadata: { ...current.metadata, org_id: orgId, plan, billing_period: period },
    });

    const { error } = await admin
      .from('subscriptions')
      .update({ plan, billing_period: period, status: updated.status, updated_at: new Date().toISOString() })
      .eq('org_id', orgId);
    if (error) throw error;

    return json({ success: true, plan, billing_period: period, status: updated.status });
  } catch (error) {
    return errorResponse(error, 'update-subscription');
  }
});
