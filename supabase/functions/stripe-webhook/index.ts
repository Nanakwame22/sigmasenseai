import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7';

// Stripe calls this directly (no Supabase JWT); every request is checked
// against STRIPE_WEBHOOK_SECRET before anything is read.

const ALLOWED_STATUSES = new Set([
  'active', 'trialing', 'past_due', 'canceled', 'incomplete', 'incomplete_expired', 'unpaid', 'paused',
]);

const iso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);

/** Works out plan and billing period from the subscription's price, falling back to metadata. */
function planFromSubscription(sub: Stripe.Subscription): { plan?: string; billing_period?: string } {
  const priceId = sub.items?.data?.[0]?.price?.id;
  if (priceId) {
    for (const plan of ['starter', 'professional']) {
      for (const period of ['monthly', 'annual']) {
        if (Deno.env.get(`STRIPE_${plan.toUpperCase()}_${period.toUpperCase()}_PRICE_ID`) === priceId) {
          return { plan, billing_period: period };
        }
      }
    }
  }
  const interval = sub.items?.data?.[0]?.price?.recurring?.interval;
  return {
    plan: sub.metadata?.plan,
    billing_period: sub.metadata?.billing_period ?? (interval === 'year' ? 'annual' : interval === 'month' ? 'monthly' : undefined),
  };
}

function subscriptionFields(sub: Stripe.Subscription) {
  const { plan, billing_period } = planFromSubscription(sub);
  return {
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    status: ALLOWED_STATUSES.has(sub.status) ? sub.status : 'incomplete',
    current_period_start: iso(sub.current_period_start),
    current_period_end: iso(sub.current_period_end),
    trial_start: iso(sub.trial_start),
    trial_end: iso(sub.trial_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    updated_at: new Date().toISOString(),
    ...(plan && ['starter', 'professional', 'enterprise'].includes(plan) ? { plan } : {}),
    ...(billing_period && ['monthly', 'annual'].includes(billing_period) ? { billing_period } : {}),
  };
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!stripeKey || !webhookSecret) {
    console.error('Stripe secrets are not configured');
    return new Response(JSON.stringify({ error: 'Not configured' }), { status: 503 });
  }

  const stripe = new Stripe(stripeKey, { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });

  let event: Stripe.Event;
  try {
    const signature = req.headers.get('stripe-signature');
    if (!signature) throw new Error('No signature');
    event = await stripe.webhooks.constructEventAsync(await req.text(), signature, webhookSecret);
  } catch (error) {
    console.error('Webhook signature check failed:', error);
    return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 400 });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  /** Updates the row for this subscription, or creates it when we know the org. */
  async function saveSubscription(sub: Stripe.Subscription, orgHint?: string | null) {
    const fields = subscriptionFields(sub);
    const { data: updated, error } = await db
      .from('subscriptions')
      .update(fields)
      .eq('stripe_subscription_id', sub.id)
      .select('id');
    if (error) throw error;
    if (updated && updated.length > 0) return;

    const orgId = orgHint ?? sub.metadata?.org_id;
    if (!orgId) {
      console.error(`No org for subscription ${sub.id}; skipped`);
      return;
    }
    const { error: upsertError } = await db.from('subscriptions').upsert(
      {
        org_id: orgId,
        plan: 'starter',
        billing_period: 'monthly',
        ...fields,
      },
      { onConflict: 'org_id' },
    );
    if (upsertError) throw upsertError;
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== 'subscription' || !session.subscription) break;
        const orgId = session.metadata?.org_id ?? session.client_reference_id;
        const sub = await stripe.subscriptions.retrieve(session.subscription as string);
        await saveSubscription(sub, orgId);
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.paused':
      case 'customer.subscription.resumed': {
        await saveSubscription(event.data.object as Stripe.Subscription);
        break;
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const { error } = await db
          .from('subscriptions')
          .update({ status: 'canceled', cancel_at_period_end: false, updated_at: new Date().toISOString() })
          .eq('stripe_subscription_id', sub.id);
        if (error) throw error;
        break;
      }

      default:
        // Other events are fine to ignore.
        break;
    }
  } catch (error) {
    // A 500 makes Stripe retry later, which is what we want for database errors.
    console.error(`Webhook ${event.type} failed:`, error);
    return new Response(JSON.stringify({ error: 'Processing failed' }), { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
