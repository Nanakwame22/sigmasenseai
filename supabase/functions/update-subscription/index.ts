import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PRICE_IDS = {
  starter_monthly: Deno.env.get('STRIPE_STARTER_MONTHLY_PRICE_ID') || 'price_starter_monthly',
  starter_annual: Deno.env.get('STRIPE_STARTER_ANNUAL_PRICE_ID') || 'price_starter_annual',
  professional_monthly: Deno.env.get('STRIPE_PROFESSIONAL_MONTHLY_PRICE_ID') || 'price_professional_monthly',
  professional_annual: Deno.env.get('STRIPE_PROFESSIONAL_ANNUAL_PRICE_ID') || 'price_professional_annual',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!stripeKey) {
      throw new Error('Stripe secret key not configured');
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: '2023-10-16',
    });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { subscriptionId, billingPeriod } = await req.json();

    if (!subscriptionId || !billingPeriod) {
      return new Response(
        JSON.stringify({ error: 'Subscription ID and billing period are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get current subscription
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const currentItem = subscription.items.data[0];

    // Get subscription from database to determine plan
    const { data: subData } = await supabase
      .from('subscriptions')
      .select('plan')
      .eq('stripe_subscription_id', subscriptionId)
      .single();

    if (!subData) {
      throw new Error('Subscription not found in database');
    }

    // Determine new price ID
    const priceKey = `${subData.plan}_${billingPeriod}` as keyof typeof PRICE_IDS;
    const newPriceId = PRICE_IDS[priceKey];

    // Update subscription
    const updatedSubscription = await stripe.subscriptions.update(subscriptionId, {
      items: [{
        id: currentItem.id,
        price: newPriceId,
      }],
      proration_behavior: 'create_prorations',
    });

    // Update database
    await supabase
      .from('subscriptions')
      .update({ billing_period: billingPeriod })
      .eq('stripe_subscription_id', subscriptionId);

    return new Response(
      JSON.stringify({ success: true, subscription: updatedSubscription }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error updating subscription:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
