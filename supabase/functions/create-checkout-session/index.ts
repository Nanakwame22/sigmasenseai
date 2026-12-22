import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import {
  appUrl, corsHeaders, errorResponse, getOrgSubscription, HttpError, json, readBody, priceIdFor, requireBillingAdmin, stripeKey,
} from './billing.ts';

// Body: { plan: 'starter'|'professional', billing_period: 'monthly'|'annual', org_id?: string }
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await readBody(req);
    const { user, orgId, admin } = await requireBillingAdmin(req, body.org_id);

    const plan = String(body.plan ?? '');
    const period = String(body.billing_period ?? '');
    const priceId = priceIdFor(plan, period);
    const base = appUrl(req);

    const existing = await getOrgSubscription(admin, orgId);
    if (existing && ['active', 'trialing', 'past_due'].includes(existing.status)) {
      throw new HttpError(409, 'This organization already has a subscription. Change the plan instead.');
    }

    const { data: org } = await admin.from('organizations').select('name, trial_ends_at').eq('id', orgId).maybeSingle();

    // The free trial starts when the organization is created, not at checkout.
    // Carry over whatever is left of it (Stripe needs at least 48 hours);
    // otherwise billing starts now.
    const trialEndMs = org?.trial_ends_at ? new Date(org.trial_ends_at).getTime() : 0;
    const carryTrial = !existing && trialEndMs > Date.now() + 48 * 60 * 60 * 1000;

    const stripe = new Stripe(stripeKey(), { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });

    let customerId = existing?.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: org?.name ?? undefined,
        metadata: { org_id: orgId, user_id: user.id },
      });
      customerId = customer.id;
    }

    const metadata = { org_id: orgId, plan, billing_period: period };
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        // During the trial no card is needed up front (as the pricing page
        // promises); the subscription ends quietly if none is added.
        ...(carryTrial
          ? {
              trial_end: Math.floor(trialEndMs / 1000),
              trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } },
            }
          : {}),
        metadata,
      },
      ...(carryTrial ? { payment_method_collection: 'if_required' as const } : {}),
      client_reference_id: orgId,
      success_url: `${base}/dashboard/billing?payment=success`,
      cancel_url: `${base}/dashboard/billing?payment=cancelled`,
      metadata,
    });

    return json({ sessionId: session.id, url: session.url });
  } catch (error) {
    return errorResponse(error, 'create-checkout-session');
  }
});
