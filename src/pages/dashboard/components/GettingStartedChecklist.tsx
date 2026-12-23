import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { planLimitMessage } from '../../../contexts/PlanContext';
import { addToast } from '../../../hooks/useToast';

/**
 * First-run checklist on the dashboard home. Each step ticks itself off from
 * real workspace data, so there is nothing to mark by hand. People can hide
 * it; that choice is remembered per person and workspace in this browser.
 */

interface Step {
  id: string;
  title: string;
  detail: string;
  to: string;
  action: string;
  alt?: { to: string; label: string };
  done: boolean;
}

const ADMIN_ROLES = new Set(['owner', 'admin']);

const hiddenKey = (orgId: string, userId: string) => `ss-getting-started-hidden:${orgId}:${userId}`;

function readHidden(key: string) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeHidden(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Private mode or blocked storage: it just shows again next time.
  }
}

interface OnboardingStatus {
  data_sources: number;
  metrics: number;
  projects: number;
  alert_preferences: number;
  members: number;
  invitations: number;
  sample_loaded: boolean;
}

export default function GettingStartedChecklist() {
  const { organizationId, user, userRole } = useAuth();
  const storageKey = organizationId && user ? hiddenKey(organizationId, user.id) : null;
  const [hidden, setHidden] = useState(() => (storageKey ? readHidden(storageKey) : false));
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [sampleBusy, setSampleBusy] = useState<'load' | 'remove' | null>(null);

  const isAdmin = ADMIN_ROLES.has((userRole ?? '').toLowerCase());

  useEffect(() => {
    if (storageKey) setHidden(readHidden(storageKey));
  }, [storageKey]);

  const load = useCallback(async () => {
    if (!organizationId || !user) return;

    // Counts ignore sample rows, so the demo never ticks steps off.
    const { data, error } = await supabase.rpc('ss_onboarding_status', { p_org: organizationId });
    if (error || !data) return;
    const st = data as OnboardingStatus;
    setStatus(st);

    const list: Step[] = [
      {
        id: 'data',
        title: 'Connect your data',
        detail: 'Upload a spreadsheet or connect a source so SigmaSense has something to measure.',
        to: '/dashboard/data-integration',
        action: 'Connect data',
        done: st.data_sources > 0,
      },
      {
        id: 'metric',
        title: 'Track your first metric',
        detail: 'Pick a number that matters, like wait time or readmissions, and set a target.',
        to: '/dashboard/metrics',
        action: 'Add a metric',
        done: st.metrics > 0,
      },
      {
        id: 'project',
        title: 'Start an improvement project',
        detail: 'Open a DMAIC project for the problem you want to fix first.',
        to: '/dashboard/dmaic',
        action: 'New project',
        alt: { to: '/dashboard/templates', label: 'Start from a template' },
        done: st.projects > 0,
      },
      {
        id: 'alerts',
        title: 'Choose how you get alerts',
        detail: 'Decide where alerts reach you: in the app, by email, SMS or Slack.',
        to: '/dashboard/alerts?settings=1',
        action: 'Set up alerts',
        done: st.alert_preferences > 0,
      },
    ];

    if (isAdmin) {
      list.push({
        id: 'team',
        title: 'Invite a teammate',
        detail: 'Improvement work goes faster with the people who own the process.',
        to: '/dashboard/team',
        action: 'Invite someone',
        done: st.members > 1 || st.invitations > 0,
      });
    }

    setSteps(list);
  }, [organizationId, user, isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  // People finish steps on other pages; catch up when they come back.
  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const runSample = async (kind: 'load' | 'remove') => {
    if (!organizationId || sampleBusy) return;
    setSampleBusy(kind);
    const { error } = await supabase.rpc(kind === 'load' ? 'ss_load_sample_data' : 'ss_remove_sample_data', {
      p_org: organizationId,
    });
    if (error) {
      setSampleBusy(null);
      addToast(planLimitMessage(error) ?? error.message ?? 'Something went wrong. Please try again.', 'error');
      return;
    }
    // Every widget on the page reads this data; a fresh load is the simplest way to show it.
    window.location.reload();
  };

  const sampleStrip = status?.sample_loaded ? (
    <section
      aria-label="Sample data"
      className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-5 py-4"
    >
      <i aria-hidden="true" className="ri-flask-line text-violet-700 text-lg hidden sm:block"></i>
      <p className="flex-1 text-sm text-violet-950">
        <span className="font-semibold">You're exploring sample data.</span> Five metrics and one project marked
        "Sample" show how SigmaSense works. They don't count toward your setup steps.
      </p>
      {isAdmin && (
        <button
          type="button"
          onClick={() => runSample('remove')}
          disabled={!!sampleBusy}
          className="self-start sm:self-auto h-10 px-4 rounded-full border border-violet-300 bg-white text-sm font-semibold text-violet-900 hover:bg-violet-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500"
        >
          {sampleBusy === 'remove' ? 'Removing…' : 'Remove sample data'}
        </button>
      )}
    </section>
  ) : null;

  if (hidden || !steps) return sampleStrip;

  // Offer the demo only to a workspace that has nothing of its own yet.
  const offerSample = isAdmin && status && !status.sample_loaded && status.metrics === 0 && status.projects === 0;

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;
  const nextId = steps.find((s) => !s.done)?.id;
  const pct = Math.round((doneCount / steps.length) * 100);

  const hide = () => {
    if (storageKey) writeHidden(storageKey);
    setHidden(true);
  };

  if (allDone) {
    return (
      <>
      {sampleStrip}
      <section
        aria-label="Getting started"
        className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white rounded-2xl border border-emerald-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-5"
      >
        <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center flex-shrink-0">
          <i aria-hidden="true" className="ri-check-double-line text-emerald-600 text-lg"></i>
        </div>
        <div className="flex-1">
          <h2 className="text-base font-semibold text-[#0B1F29]">Your workspace is ready</h2>
          <p className="text-sm text-slate-500 mt-0.5">Data, metrics, a project and alerts are all in place. Nice work.</p>
        </div>
        <button
          type="button"
          onClick={hide}
          className="self-start sm:self-auto h-10 px-4 rounded-full border border-slate-200 text-sm font-semibold text-[#0B1F29] hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500"
        >
          Dismiss
        </button>
      </section>
      </>
    );
  }

  return (
    <>
    {sampleStrip}
    <section
      aria-labelledby="getting-started-title"
      className="bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="getting-started-title" className="text-lg font-semibold text-[#0B1F29] tracking-[-0.01em]">
            Get your workspace ready
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {doneCount === 0
              ? 'A few steps and your dashboard starts showing real signals.'
              : `${doneCount} of ${steps.length} done. ${steps.length - doneCount === 1 ? 'One step' : `${steps.length - doneCount} steps`} to go.`}
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          aria-label="Hide getting started checklist"
          title="Hide"
          className="w-9 h-9 -mr-1 -mt-1 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer flex-shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500"
        >
          <i aria-hidden="true" className="ri-close-line text-lg"></i>
        </button>
      </div>

      <div
        className="mt-4 h-1.5 rounded-full bg-slate-100 overflow-hidden"
        role="progressbar"
        aria-valuenow={doneCount}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-label="Setup progress"
      >
        <div className="h-full bg-cyan-600 rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
      </div>

      <ol className="mt-4 divide-y divide-slate-100">
        {steps.map((step) => {
          const isNext = step.id === nextId;
          return (
            <li key={step.id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3.5 first:pt-2 last:pb-0">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                    step.done
                      ? 'bg-emerald-600 text-white'
                      : isNext
                        ? 'border-2 border-cyan-600'
                        : 'border-2 border-slate-200'
                  }`}
                >
                  {step.done && <i className="ri-check-line text-sm"></i>}
                </span>
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${step.done ? 'text-slate-400 line-through decoration-slate-300' : 'text-[#0B1F29]'}`}>
                    {step.title}
                    <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
                  </p>
                  {!step.done && <p className="text-sm text-slate-500 mt-0.5 leading-snug">{step.detail}</p>}
                </div>
              </div>

              {!step.done && (
                <div className="flex items-center gap-3 pl-9 sm:pl-0 flex-shrink-0">
                  {step.alt && isNext && (
                    <Link to={step.alt.to} className="text-sm font-medium text-slate-500 hover:text-[#0B1F29] underline-offset-2 hover:underline">
                      {step.alt.label}
                    </Link>
                  )}
                  <Link
                    to={step.to}
                    className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 ${
                      isNext
                        ? 'bg-[#0B1F29] text-white hover:bg-[#143340]'
                        : 'border border-slate-200 text-[#0B1F29] hover:bg-slate-50'
                    }`}
                  >
                    {step.action}
                    <i aria-hidden="true" className="ri-arrow-right-line"></i>
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {offerSample && (
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3.5">
          <p className="flex-1 text-sm text-slate-600">
            <span className="font-semibold text-[#0B1F29]">Want to look around first?</span> Load a sample emergency
            department with 30 days of metrics and a DMAIC project. You can remove it in one click.
          </p>
          <button
            type="button"
            onClick={() => runSample('load')}
            disabled={!!sampleBusy}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-slate-300 bg-white text-sm font-semibold text-[#0B1F29] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500"
          >
            <i aria-hidden="true" className="ri-flask-line"></i>
            {sampleBusy === 'load' ? 'Loading…' : 'Load sample data'}
          </button>
        </div>
      )}
    </section>
    </>
  );
}
