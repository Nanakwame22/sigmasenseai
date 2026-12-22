import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../hooks/useToast';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { PLANS, planInfo, priceLabel, type BillingPeriod, type PlanId } from '../../lib/plans';
import { usePlan, type Entitlements } from '../../contexts/PlanContext';

interface Subscription {
  plan: string;
  status: string;
  billing_period: BillingPeriod;
  current_period_end: string | null;
  trial_end: string | null;
  cancel_at_period_end: boolean | null;
  stripe_subscription_id: string | null;
}

interface Invoice {
  id: string;
  number: string | null;
  status: string | null;
  amount_due: number;
  amount_paid: number;
  currency: string;
  created: number;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
}

type Pending =
  | { kind: 'cancel' }
  | { kind: 'change'; plan: PlanId; period: BillingPeriod }
  | null;

const LIVE_STATUSES = ['active', 'trialing', 'past_due'];

/** Calls a billing edge function and turns error responses into readable messages. */
async function callBilling<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    let message = 'Something went wrong. Please try again.';
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
      } catch {
        /* keep the generic message */
      }
    }
    throw new Error(message);
  }
  return data as T;
}

const formatDate = (iso: string | number | null | undefined) => {
  if (iso === null || iso === undefined) return '';
  const d = typeof iso === 'number' ? new Date(iso * 1000) : new Date(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatMoney = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

function statusBadge(sub: Subscription) {
  if (sub.cancel_at_period_end && LIVE_STATUSES.includes(sub.status)) {
    return { label: `Ends ${formatDate(sub.current_period_end)}`, cls: 'bg-amber-50 text-amber-800 ring-amber-200' };
  }
  switch (sub.status) {
    case 'trialing':
      return { label: `Trial until ${formatDate(sub.trial_end)}`, cls: 'bg-cyan-50 text-cyan-800 ring-cyan-200' };
    case 'active':
      return { label: 'Active', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' };
    case 'past_due':
    case 'unpaid':
      return { label: 'Payment overdue', cls: 'bg-red-50 text-red-700 ring-red-200' };
    case 'canceled':
      return { label: 'Cancelled', cls: 'bg-slate-100 text-slate-700 ring-slate-200' };
    default:
      return { label: sub.status.replace(/_/g, ' '), cls: 'bg-slate-100 text-slate-700 ring-slate-200' };
  }
}

function UsageRow({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const full = limit !== null && used >= limit;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-slate-600">{label}</span>
        <span className={`tabular-nums ${full ? 'font-medium text-amber-800' : 'text-slate-900'}`}>
          {used}
          {limit === null ? <span className="text-slate-500"> · unlimited</span> : <> of {limit}</>}
        </span>
      </div>
      {limit !== null && (
        <div className="mt-1.5 h-1.5 rounded-full bg-slate-100" aria-hidden>
          <div className={`h-1.5 rounded-full ${full ? 'bg-amber-500' : 'bg-cyan-600'}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function UsagePanel({ e }: { e: Entitlements }) {
  if (e.read_only) return null;
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-base font-semibold text-gray-900">Usage</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-3">
        <UsageRow label="Team members (incl. invitations)" used={e.seats_used} limit={e.seat_limit} />
        <UsageRow label="Active projects" used={e.projects_active} limit={e.project_limit} />
        <div className="text-sm">
          <span className="text-slate-600">API keys and webhooks</span>
          <p className={`mt-0.5 ${e.api_access ? 'text-slate-900' : 'text-slate-500'}`}>
            {e.api_access ? 'Included' : 'Professional plan only'}
          </p>
        </div>
      </div>
    </section>
  );
}

export default function BillingPage() {
  const { organizationId, organization, userRole } = useAuth();
  const { showToast } = useToast();
  const planCtx = usePlan();
  const ent = planCtx.entitlements;
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [period, setPeriod] = useState<BillingPeriod>('annual');
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const canManage = userRole === 'admin' || userRole === 'owner';

  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('subscriptions')
      .select('plan, status, billing_period, current_period_end, trial_end, cancel_at_period_end, stripe_subscription_id')
      .eq('org_id', organizationId)
      .maybeSingle();
    if (error) showToast('Could not load your plan', 'error');
    setSubscription((data as Subscription) ?? null);
    if (data?.billing_period) setPeriod(data.billing_period as BillingPeriod);

    if (canManage && data) {
      try {
        const res = await callBilling<{ invoices: Invoice[] }>('get-invoices', { org_id: organizationId });
        setInvoices(res.invoices ?? []);
        setInvoicesError(null);
      } catch (e) {
        setInvoicesError((e as Error).message);
      }
    } else {
      setInvoices([]);
    }
    planCtx.refresh();
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId, canManage, showToast, planCtx.refresh]);

  useEffect(() => {
    load();
  }, [load]);

  // Back from Stripe Checkout.
  useEffect(() => {
    const payment = searchParams.get('payment');
    if (!payment) return;
    if (payment === 'success') showToast('Your plan is set up. It can take a moment to show here.', 'success', 6000);
    if (payment === 'cancelled') showToast('Checkout was cancelled. Nothing was charged.', 'info');
    searchParams.delete('payment');
    setSearchParams(searchParams, { replace: true });
    // Stripe's webhook may land a second or two after the redirect.
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch (e) {
      showToast((e as Error).message, 'error', 6000);
    } finally {
      setBusy(null);
    }
  };

  const startCheckout = (plan: PlanId) =>
    run(`checkout-${plan}`, async () => {
      const res = await callBilling<{ url: string }>('create-checkout-session', {
        org_id: organizationId,
        plan,
        billing_period: period,
      });
      window.location.assign(res.url);
    });

  const openPortal = () =>
    run('portal', async () => {
      const res = await callBilling<{ url: string }>('create-portal-session', { org_id: organizationId });
      window.location.assign(res.url);
    });

  const confirmPending = () => {
    const p = pending;
    setPending(null);
    if (!p) return;
    if (p.kind === 'cancel') {
      run('cancel', async () => {
        await callBilling('cancel-subscription', { org_id: organizationId });
        showToast('Your plan will end at the close of this billing period.', 'success');
        await load();
      });
    } else {
      run('change', async () => {
        await callBilling('update-subscription', { org_id: organizationId, plan: p.plan, billing_period: p.period });
        showToast(`Switched to ${planInfo(p.plan)?.name} (${p.period}).`, 'success');
        await load();
      });
    }
  };

  const resume = () =>
    run('resume', async () => {
      await callBilling('cancel-subscription', { org_id: organizationId, resume: true });
      showToast('Your plan will continue.', 'success');
      await load();
    });

  const live = subscription && LIVE_STATUSES.includes(subscription.status);
  const current = planInfo(subscription?.plan);

  if (!organizationId) {
    return <div className="p-6 text-sm text-slate-500">Choose an organization to see its billing.</div>;
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Plan, payment details and invoices for {organization?.name ?? 'your organization'}.
        </p>
      </div>

      {!canManage && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <i className="ri-lock-line mr-2" aria-hidden />
          Only organization admins can change the plan or see invoices.
        </div>
      )}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="h-56 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      ) : live && subscription && current ? (
        <>
          {/* Current plan */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm text-slate-500">Current plan</p>
                <div className="mt-1 flex items-center gap-3">
                  <h2 className="text-xl font-semibold text-gray-900">{current.name}</h2>
                  {(() => {
                    const b = statusBadge(subscription);
                    return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${b.cls}`}>{b.label}</span>;
                  })()}
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {priceLabel(current, subscription.billing_period)}
                  {subscription.current_period_end && !subscription.cancel_at_period_end && (
                    <>
                      {' · '}
                      {subscription.status === 'trialing' ? 'first charge' : 'renews'}{' '}
                      {formatDate(subscription.current_period_end)}
                    </>
                  )}
                </p>
                {subscription.status === 'past_due' && (
                  <p className="mt-2 text-sm text-red-700">
                    The last payment didn't go through. Update your card to keep access.
                  </p>
                )}
              </div>
              {canManage && (
                <button
                  onClick={openPortal}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <i className={busy === 'portal' ? 'ri-loader-4-line animate-spin' : 'ri-bank-card-line'} aria-hidden />
                  Payment details
                </button>
              )}
            </div>

            {canManage && (
              <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
                {subscription.cancel_at_period_end ? (
                  <button
                    onClick={resume}
                    disabled={busy !== null}
                    className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-800 disabled:opacity-50 cursor-pointer"
                  >
                    {busy === 'resume' ? 'Saving…' : 'Keep my plan'}
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() =>
                        setPending({
                          kind: 'change',
                          plan: current.id,
                          period: subscription.billing_period === 'annual' ? 'monthly' : 'annual',
                        })
                      }
                      disabled={busy !== null}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Switch to {subscription.billing_period === 'annual' ? 'monthly' : 'annual'} billing
                    </button>
                    {PLANS.filter((p) => p.id !== current.id).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setPending({ kind: 'change', plan: p.id, period: subscription.billing_period })}
                        disabled={busy !== null}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        {p.monthly > current.monthly ? 'Upgrade' : 'Move'} to {p.name}
                      </button>
                    ))}
                    <button
                      onClick={() => setPending({ kind: 'cancel' })}
                      disabled={busy !== null}
                      className="ml-auto rounded-lg px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                    >
                      Cancel plan
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {ent && <UsagePanel e={ent} />}

          {/* Invoices */}
          {canManage && (
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
              <h2 className="px-6 pt-5 pb-3 text-base font-semibold text-gray-900">Invoices</h2>
              {invoicesError ? (
                <p className="px-6 pb-6 text-sm text-red-700">{invoicesError}</p>
              ) : invoices.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-slate-500">
                  No invoices yet. Your first one arrives when the trial ends.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium text-slate-500">
                        <th className="px-6 py-2.5">Date</th>
                        <th className="px-6 py-2.5">Invoice</th>
                        <th className="px-6 py-2.5 text-right">Amount</th>
                        <th className="px-6 py-2.5">Status</th>
                        <th className="px-6 py-2.5"><span className="sr-only">Links</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((inv) => (
                        <tr key={inv.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-6 py-3 text-slate-700">{formatDate(inv.created)}</td>
                          <td className="px-6 py-3 text-slate-700">{inv.number ?? '—'}</td>
                          <td className="px-6 py-3 text-right tabular-nums text-slate-900">
                            {formatMoney(inv.status === 'paid' ? inv.amount_paid : inv.amount_due, inv.currency)}
                          </td>
                          <td className="px-6 py-3 capitalize text-slate-700">{inv.status ?? ''}</td>
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            {inv.hosted_invoice_url && (
                              <a href={inv.hosted_invoice_url} target="_blank" rel="noreferrer" className="text-cyan-700 hover:underline">
                                View
                              </a>
                            )}
                            {inv.invoice_pdf && (
                              <a href={inv.invoice_pdf} target="_blank" rel="noreferrer" className="ml-4 text-cyan-700 hover:underline">
                                PDF
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      ) : ent?.source === 'exempt' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Unlimited access</h2>
          <p className="mt-1 text-sm text-slate-600">
            This organization has full access without a subscription. Nothing to pay here.
          </p>
        </section>
      ) : (
        /* No live plan: choose one */
        <section>
          {ent?.source === 'trial' && planCtx.trialDaysLeft !== null && (
            <div className="mb-6 rounded-2xl border border-cyan-200 bg-cyan-50 px-5 py-4 text-sm text-cyan-900">
              <p className="font-medium">
                Free trial: {planCtx.trialDaysLeft === 0 ? 'ends today' : `${planCtx.trialDaysLeft} day${planCtx.trialDaysLeft === 1 ? '' : 's'} left`}
              </p>
              <p className="mt-0.5 text-cyan-800">
                You have everything in Professional until {formatDate(ent.trial_ends_at)}. Choose a plan before then to keep making changes.
              </p>
            </div>
          )}
          {ent?.read_only && (
            <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">
              <p className="font-medium">Your workspace is read-only</p>
              <p className="mt-0.5 text-red-800">
                Your data is safe and you can still view everything. Choose a plan to start making changes again.
              </p>
            </div>
          )}
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                {subscription?.status === 'canceled' ? 'Your plan has ended. Choose a plan to continue.' : 'Choose a plan'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {subscription || ent?.source !== 'trial'
                  ? 'Billing starts as soon as you confirm.'
                  : 'No card needed until your trial ends.'}
              </p>
            </div>
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Billing period">
              {(['monthly', 'annual'] as BillingPeriod[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  aria-pressed={period === p}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium capitalize cursor-pointer ${
                    period === p ? 'bg-white text-gray-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-gray-900'
                  }`}
                >
                  {p}
                  {p === 'annual' && <span className="ml-1.5 text-xs text-cyan-700">save 17%</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {PLANS.map((plan) => (
              <div key={plan.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-semibold text-gray-900">{plan.name}</h3>
                <p className="mt-1 text-sm text-slate-500">{plan.summary}</p>
                <p className="mt-5">
                  <span className="text-3xl font-semibold tabular-nums text-gray-900">
                    ${period === 'annual' ? plan.annual : plan.monthly}
                  </span>
                  <span className="text-sm text-slate-500"> /month</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {period === 'annual' ? `Billed $${(plan.annual * 12).toLocaleString()} a year` : 'Billed monthly'}
                </p>
                <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700">
                  {plan.highlights.map((h) => (
                    <li key={h} className="flex gap-2">
                      <i className="ri-check-line text-cyan-700" aria-hidden />
                      {h}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => startCheckout(plan.id)}
                  disabled={!canManage || busy !== null}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-cyan-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {busy === `checkout-${plan.id}` && <i className="ri-loader-4-line animate-spin" aria-hidden />}
                  {`Choose ${plan.name}`}
                </button>
              </div>
            ))}
          </div>
          <p className="mt-5 text-sm text-slate-500">
            Need more seats, single sign-on or on-premise hosting?{' '}
            <a href="mailto:sales@sigmasense.ai" className="text-cyan-700 hover:underline">
              Talk to us about Enterprise
            </a>
            .
          </p>
        </section>
      )}

      <ConfirmDialog
        isOpen={pending !== null}
        title={pending?.kind === 'cancel' ? 'Cancel your plan?' : 'Change your plan?'}
        message={
          pending?.kind === 'cancel'
            ? `You keep full access until ${formatDate(subscription?.current_period_end)}. After that the plan ends and you won't be charged again. You can undo this before then.`
            : pending?.kind === 'change'
              ? `Switch to ${planInfo(pending.plan)?.name} at ${priceLabel(planInfo(pending.plan)!, pending.period)}. Stripe adjusts your next invoice for the days left in this period.`
              : ''
        }
        confirmText={pending?.kind === 'cancel' ? 'Cancel plan' : 'Switch plan'}
        cancelText={pending?.kind === 'cancel' ? 'Keep plan' : 'Not now'}
        variant={pending?.kind === 'cancel' ? 'danger' : 'primary'}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
