import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import {
  appUrl, corsHeaders, errorResponse, getOrgSubscription, HttpError, json, readBody, requireBillingAdmin, stripeKey,
} from './billing.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await readBody(req);
    const { orgId, admin } = await requireBillingAdmin(req, body.org_id);

    // The customer comes from the caller's own organization, never the request.
    const sub = await getOrgSubscription(admin, orgId);
    if (!sub) throw new HttpError(404, 'This organization has no billing account yet');

    const stripe = new Stripe(stripeKey(), { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${appUrl(req)}/dashboard/organization`,
    });

    return json({ url: session.url });
  } catch (error) {
    return errorResponse(error, 'create-portal-session');
  }
});
