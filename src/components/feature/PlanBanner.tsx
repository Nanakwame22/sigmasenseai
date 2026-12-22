import { Link, useLocation } from 'react-router-dom';
import { usePlan } from '../../contexts/PlanContext';

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

/**
 * One quiet line above dashboard pages when the plan needs attention:
 * trial ending soon, trial over (read-only), payment overdue or plan ending.
 */
export default function PlanBanner() {
  const { entitlements: e, trialDaysLeft } = usePlan();
  const { pathname } = useLocation();
  if (!e) return null;

  let tone: 'info' | 'warn' | 'stop' | null = null;
  let text = '';
  let action = 'Choose a plan';

  if (e.read_only) {
    tone = 'stop';
    text = 'Your free trial has ended. You can still view everything, but changes are paused until you choose a plan.';
  } else if (e.subscription_status === 'past_due') {
    tone = 'stop';
    text = "Your last payment didn't go through. Update your card to keep access.";
    action = 'Update payment';
  } else if (e.source === 'subscription' && e.cancel_at_period_end) {
    tone = 'warn';
    text = `Your plan ends on ${fmt(e.current_period_end)}. After that the workspace becomes read-only.`;
    action = 'Keep my plan';
  } else if (trialDaysLeft !== null && trialDaysLeft <= 7) {
    tone = trialDaysLeft <= 2 ? 'warn' : 'info';
    text =
      trialDaysLeft === 0
        ? 'Your free trial ends today.'
        : `Your free trial ends in ${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'} (${fmt(e.trial_ends_at)}).`;
  }

  if (!tone) return null;

  const styles = {
    info: 'border-cyan-200 bg-cyan-50 text-cyan-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
    stop: 'border-red-200 bg-red-50 text-red-900',
  }[tone];
  const icon = { info: 'ri-time-line', warn: 'ri-error-warning-line', stop: 'ri-lock-line' }[tone];

  return (
    <div role="status" className={`mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-sm ${styles}`}>
      <i className={`${icon} text-base`} aria-hidden />
      <span className="flex-1 min-w-[12rem]">{text}</span>
      {pathname !== '/dashboard/billing' && (
        <Link to="/dashboard/billing" className="font-medium underline underline-offset-2 hover:no-underline whitespace-nowrap">
          {action}
        </Link>
      )}
    </div>
  );
}
