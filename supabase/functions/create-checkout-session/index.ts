import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!stripeKey) {
      throw new Error('STRIPE_SECRET_KEY not configured');
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: '2023-10-16',
      httpClient: Stripe.createFetchHttpClient(),
    });

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    );

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    const { plan, billing_period, org_id } = await req.json();

    if (!plan || !billing_period || !org_id) {
      throw new Error('Missing required fields: plan, billing_period, org_id');
    }

    // Validate plan and billing_period
    if (!['starter', 'professional'].includes(plan)) {
      throw new Error('Invalid plan. Must be starter or professional');
    }

    if (!['monthly', 'annual'].includes(billing_period)) {
      throw new Error('Invalid billing_period. Must be monthly or annual');
    }

    // Verify user belongs to the organization
    const { data: userOrg, error: orgError } = await supabaseClient
      .from('user_organizations')
      .select('org_id')
      .eq('user_id', user.id)
      .eq('org_id', org_id)
      .maybeSingle();

    if (orgError || !userOrg) {
      throw new Error('User does not belong to this organization');
    }

    // Get organization details
    const { data: org, error: orgFetchError } = await supabaseClient
      .from('organizations')
      .select('name')
      .eq('id', org_id)
      .maybeSingle();

    if (orgFetchError || !org) {
      throw new Error('Organization not found');
    }

    // Check if subscription already exists
    const { data: existingSub } = await supabaseClient
      .from('subscriptions')
      .select('stripe_customer_id, status')
      .eq('org_id', org_id)
      .maybeSingle();

    // Price IDs mapping (replace with your actual Stripe Price IDs)
    const priceIds: Record<string, Record<string, string>> = {
      starter: {
        monthly: 'price_starter_monthly', // Replace with actual Stripe Price ID
        annual: 'price_starter_annual',   // Replace with actual Stripe Price ID
      },
      professional: {
        monthly: 'price_professional_monthly', // Replace with actual Stripe Price ID
        annual: 'price_professional_annual',   // Replace with actual Stripe Price ID
      },
    };

    const priceId = priceIds[plan][billing_period];

    // Create or retrieve Stripe customer
    let customerId = existingSub?.stripe_customer_id;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: {
          org_id: org_id,
          user_id: user.id,
        },
      });
      customerId = customer.id;
    }

    // Create checkout session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      subscription_data: {
        trial_period_days: 14,
        metadata: {
          org_id: org_id,
          plan: plan,
          billing_period: billing_period,
        },
      },
      success_url: `${req.headers.get('origin')}/dashboard?payment=success`,
      cancel_url: `${req.headers.get('origin')}/#pricing`,
      metadata: {
        org_id: org_id,
        plan: plan,
        billing_period: billing_period,
      },
    });

    return new Response(
      JSON.stringify({
        sessionId: session.id,
        url: session.url
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    );
  }
});
