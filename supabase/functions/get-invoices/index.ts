import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import { corsHeaders, errorResponse, getOrgSubscription, json, readBody, requireBillingAdmin, stripeKey } from './billing.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await readBody(req);
    const { orgId, admin } = await requireBillingAdmin(req, body.org_id);

    const sub = await getOrgSubscription(admin, orgId);
    if (!sub) return json({ invoices: [] });

    const stripe = new Stripe(stripeKey(), { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });
    const invoices = await stripe.invoices.list({ customer: sub.stripe_customer_id, limit: 12 });

    // Only what a billing page needs; no raw customer objects.
    return json({
      invoices: invoices.data.map((inv: Stripe.Invoice) => ({
        id: inv.id,
        number: inv.number,
        status: inv.status,
        amount_due: inv.amount_due,
        amount_paid: inv.amount_paid,
        currency: inv.currency,
        created: inv.created,
        period_start: inv.period_start,
        period_end: inv.period_end,
        hosted_invoice_url: inv.hosted_invoice_url,
        invoice_pdf: inv.invoice_pdf,
      })),
    });
  } catch (error) {
    return errorResponse(error, 'get-invoices');
  }
});
