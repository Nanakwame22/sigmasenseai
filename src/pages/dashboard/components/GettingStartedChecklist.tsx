import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';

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

async function countRows(table: string, column: string, value: string) {
  const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq(column, value);
  return error ? 0 : count ?? 0;
}

export default function GettingStartedChecklist() {
  const { organizationId, user, userRole } = useAuth();
  const storageKey = organizationId && user ? hiddenKey(organizationId, user.id) : null;
  const [hidden, setHidden] = useState(() => (storageKey ? readHidden(storageKey) : false));
  const [steps, setSteps] = useState<Step[] | null>(null);

  const isAdmin = ADMIN_ROLES.has((userRole ?? '').toLowerCase());

  useEffect(() => {
    if (storageKey) setHidden(readHidden(storageKey));
  }, [storageKey]);

  const load = useCallback(async () => {
    if (!organizationId || !user) return;

    const [sources, uploads, metrics, projects, prefs, members, invites] = await Promise.all([
      countRows('data_sources', 'organization_id', organizationId),
      countRows('uploaded_files', 'organization_id', organizationId),
      countRows('metrics', 'organization_id', organizationId),
      countRows('dmaic_projects', 'organization_id', organizationId),
      supabase
        .from('alert_preferences')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('user_id', user.id)
        .then(({ count }) => count ?? 0),
      isAdmin ? countRows('user_organizations', 'organization_id', organizationId) : Promise.resolve(0),
      isAdmin ? countRows('organization_invitations', 'organization_id', organizationId) : Promise.resolve(0),
    ]);

    const list: Step[] = [
      {
        id: 'data',
        title: 'Connect your data',
        detail: 'Upload a spreadsheet or connect a source so SigmaSense has something to measure.',
        to: '/dashboard/data-integration',
        action: 'Connect data',
        done: sources + uploads > 0,
      },
      {
        id: 'metric',
        title: 'Track your first metric',
        detail: 'Pick a number that matters, like wait time or readmissions, and set a target.',
        to: '/dashboard/metrics',
        action: 'Add a metric',
        done: metrics > 0,
      },
      {
        id: 'project',
        title: 'Start an improvement project',
        detail: 'Open a DMAIC project for the problem you want to fix first.',
        to: '/dashboard/dmaic',
        action: 'New project',
        alt: { to: '/dashboard/templates', label: 'Start from a template' },
        done: projects > 0,
      },
      {
        id: 'alerts',
        title: 'Choose how you get alerts',
        detail: 'Decide where alerts reach you: in the app, by email, SMS or Slack.',
        to: '/dashboard/alerts?settings=1',
        action: 'Set up alerts',
        done: prefs > 0,
      },
    ];

    if (isAdmin) {
      list.push({
        id: 'team',
        title: 'Invite a teammate',
        detail: 'Improvement work goes faster with the people who own the process.',
        to: '/dashboard/team',
        action: 'Invite someone',
        done: members > 1 || invites > 0,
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

  if (hidden || !steps) return null;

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
    );
  }

  return (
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
    </section>
  );
}
