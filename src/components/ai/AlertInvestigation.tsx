// Investigation agent panel for an alert. The agent runs on the server: it
// looks through the metric's history, data quality, related metrics, earlier
// alerts and open actions, writes a root-cause report and proposes actions.
// Nothing changes until a person approves a proposal here.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AiError,
  decideInvestigationAction,
  investigateAlert,
  latestInvestigation,
  type Investigation,
  type InvestigationAction,
} from '../../services/aiAssist';

const POLL_MS = 2500;
const STALE_MS = 4 * 60_000; // a run older than this that is still "running" did not finish

const CONFIDENCE: Record<string, string> = {
  high: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};
const PRIORITY: Record<string, string> = {
  critical: 'text-red-700',
  high: 'text-orange-700',
  medium: 'text-amber-700',
  low: 'text-slate-600',
};
const KIND: Record<string, { label: string; icon: string; approve: string }> = {
  create_action_item: { label: 'Action item', icon: 'ri-task-line', approve: 'Create action item' },
  start_root_cause: { label: 'Root-cause analysis', icon: 'ri-node-tree', approve: 'Start analysis' },
  acknowledge_alert: { label: 'Alert status', icon: 'ri-eye-line', approve: 'Acknowledge alert' },
};
const RESULT_LINK: Record<string, { to: string; label: string }> = {
  action_items: { to: '/dashboard/action-tracker', label: 'Open Action Tracker' },
  root_cause_analyses: { to: '/dashboard/root-cause', label: 'Open Root Cause' },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function ProposedAction({ action, onDecided }: { action: InvestigationAction; onDecided: (acknowledged: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(action.title);
  const [description, setDescription] = useState(action.description);
  const [priority, setPriority] = useState(action.priority);
  const [busy, setBusy] = useState<'approve' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = KIND[action.kind] ?? KIND.create_action_item;

  const decide = async (decision: 'approve' | 'dismiss') => {
    setBusy(decision);
    setError(null);
    try {
      await decideInvestigationAction(action.id, decision, editing ? { title, description, priority } : undefined);
      onDecided(decision === 'approve' && action.kind === 'acknowledge_alert');
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Could not save your decision.');
    } finally {
      setBusy(null);
    }
  };

  const decided = action.status !== 'proposed';
  const link = action.result_table ? RESULT_LINK[action.result_table] : undefined;

  return (
    <li className={`rounded-xl border p-3 ${decided ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-medium text-slate-600">
          <i aria-hidden="true" className={kind.icon}></i> {kind.label}
        </span>
        {action.kind !== 'acknowledge_alert' && (
          <span className={`font-medium capitalize ${PRIORITY[action.priority]}`}>{action.priority} priority</span>
        )}
        {action.due_in_days != null && action.kind === 'create_action_item' && (
          <span className="text-slate-500">due in {action.due_in_days} day{action.due_in_days === 1 ? '' : 's'}</span>
        )}
        {action.status === 'approved' && <span className="ml-auto font-semibold text-emerald-700">Approved</span>}
        {action.status === 'dismissed' && <span className="ml-auto font-semibold text-slate-500">Dismissed</span>}
      </div>

      {editing && !decided ? (
        <div className="mt-2 space-y-2">
          <label className="block text-xs font-medium text-slate-600">
            Title
            <input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Details
            <textarea value={description} maxLength={2000} rows={3} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
          </label>
          {action.kind !== 'acknowledge_alert' && (
            <label className="block text-xs font-medium text-slate-600">
              Priority
              <select value={priority} onChange={(e) => setPriority(e.target.value as InvestigationAction['priority'])} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900">
                {['low', 'medium', 'high', 'critical'].map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
              </select>
            </label>
          )}
        </div>
      ) : (
        <>
          <p className={`mt-1 text-sm font-semibold ${decided ? 'text-slate-600' : 'text-slate-900'}`}>{action.title}</p>
          {action.description && <p className="mt-0.5 text-sm text-slate-700">{action.description}</p>}
          {action.rationale && <p className="mt-1 text-xs text-slate-500">Why: {action.rationale}</p>}
        </>
      )}

      {!decided && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => decide('approve')}
            disabled={busy !== null || (editing && !title.trim())}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {busy === 'approve' && <i aria-hidden="true" className="ri-loader-4-line animate-spin"></i>}
            {kind.approve}
          </button>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            disabled={busy !== null}
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {editing ? 'Done editing' : 'Edit'}
          </button>
          <button
            type="button"
            onClick={() => decide('dismiss')}
            disabled={busy !== null}
            className="min-h-[36px] rounded-lg px-3 text-sm font-medium text-slate-500 hover:text-slate-800 disabled:opacity-60"
          >
            Dismiss
          </button>
        </div>
      )}
      {action.status === 'approved' && link && (
        <Link to={link.to} className="mt-2 inline-block text-xs font-medium text-cyan-700 hover:underline">{link.label}</Link>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  );
}

export default function AlertInvestigation({ alertId, onAlertChanged }: { alertId: string; onAlertChanged?: () => void }) {
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [actions, setActions] = useState<InvestigationAction[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    const res = await latestInvestigation(alertId);
    setInvestigation(res.investigation);
    setActions(res.actions);
    setLoaded(true);
    return res.investigation;
  }, [alertId]);

  const isLive = (inv: Investigation | null) =>
    inv?.status === 'running' && Date.now() - new Date(inv.created_at).getTime() < STALE_MS;

  // Poll while the agent is working.
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      const inv = await load().catch(() => null);
      if (!cancelled && isLive(inv)) timer.current = window.setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      cancelled = true;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [load]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await investigateAlert(alertId);
      const poll = async () => {
        const inv = await load().catch(() => null);
        if (isLive(inv)) timer.current = window.setTimeout(poll, POLL_MS);
      };
      await poll();
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Could not start the investigation.');
    } finally {
      setStarting(false);
    }
  };

  const onDecided = async (acknowledged: boolean) => {
    await load();
    if (acknowledged) onAlertChanged?.();
  };

  if (!loaded) return <div className="h-20 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading investigation" />;

  const live = isLive(investigation);
  const stale = investigation?.status === 'running' && !live;
  const report = investigation?.status === 'completed' ? investigation.report : null;
  const steps = investigation?.steps ?? [];
  const pending = actions.filter((a) => a.status === 'proposed').length;

  // Not run yet, or the last run failed or never finished.
  if (!investigation || investigation.status === 'failed' || stale) {
    return (
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Investigate with the AI agent</p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
              It checks this metric's history, data quality, related metrics, earlier alerts and open actions, then writes a root-cause report
              and proposes next steps. Nothing changes until you approve it. Takes about a minute.
            </p>
          </div>
          <button
            type="button"
            onClick={start}
            disabled={starting}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
          >
            <i aria-hidden="true" className={starting ? 'ri-loader-4-line animate-spin' : 'ri-search-eye-line'}></i>
            {investigation ? 'Try again' : 'Start investigation'}
          </button>
        </div>
        {investigation?.status === 'failed' && <p className="mt-3 text-sm text-red-700">The last investigation failed: {investigation.error ?? 'unknown error'}</p>}
        {stale && <p className="mt-3 text-sm text-amber-800">The last investigation did not finish.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  const stepList = (
    <ol className="space-y-1.5">
      {steps.map((s, i) => (
        <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
          <i aria-hidden="true" className="ri-check-line mt-0.5 text-emerald-600"></i>
          <span>{s.summary}</span>
        </li>
      ))}
    </ol>
  );

  if (live) {
    return (
      <section aria-label="AI investigation in progress" className="rounded-2xl border border-indigo-200 bg-white p-4">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-800">
          <i aria-hidden="true" className="ri-search-eye-line"></i> Investigating
        </p>
        <div className="mt-3" aria-live="polite">
          {stepList}
          <p className="mt-2 flex items-center gap-2 text-sm text-slate-500">
            <i aria-hidden="true" className="ri-loader-4-line animate-spin"></i>
            {steps.length ? 'Looking further…' : 'Planning the investigation…'}
          </p>
        </div>
        <p className="mt-3 text-xs text-slate-500">You can close this window; the investigation keeps running and will be here when you come back.</p>
      </section>
    );
  }

  if (!report) return null;

  return (
    <section aria-label="AI investigation" className="rounded-2xl border border-indigo-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-800">
          <i aria-hidden="true" className="ri-search-eye-line"></i> AI investigation
        </p>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${CONFIDENCE[report.overall_confidence]}`}>
          {report.overall_confidence} confidence
        </span>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-900">{report.headline}</p>
      <p className="mt-1 text-sm leading-relaxed text-slate-700">{report.summary}</p>

      {report.hypotheses.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-500">Possible causes</p>
          <ul className="mt-1.5 space-y-2">
            {report.hypotheses.map((h, i) => (
              <li key={i} className="rounded-lg bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">{h.cause}</span>
                  <span className={`rounded-full border px-1.5 py-px text-[11px] ${CONFIDENCE[h.confidence]}`}>{h.confidence}</span>
                  <span className="text-[11px] text-slate-500">{h.category}</span>
                </div>
                <p className="mt-0.5 text-sm text-slate-700">{h.evidence_for}</p>
                {h.evidence_against && <p className="mt-0.5 text-xs text-slate-500">Against or unknown: {h.evidence_against}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.conclusion && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-500">Conclusion</p>
          <p className="mt-1 text-sm text-slate-800">{report.conclusion}</p>
        </div>
      )}

      {report.data_gaps.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-500">Data that would help</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{report.data_gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
        </div>
      )}

      {actions.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-500">
            Proposed actions{pending ? ` · ${pending} waiting for approval` : ''}
          </p>
          <ul className="mt-1.5 space-y-2">
            {actions.map((a) => <ProposedAction key={`${a.id}-${a.status}`} action={a} onDecided={onDecided} />)}
          </ul>
        </div>
      )}

      {(report.findings.length > 0 || steps.length > 0) && (
        <details className="mt-4 rounded-lg border border-slate-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">How it got here ({steps.length} lookups)</summary>
          {report.findings.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {report.findings.map((f, i) => (
                <li key={i} className="text-sm text-slate-700">
                  {f.finding} <span className="text-xs text-slate-500">({f.evidence})</span>
                </li>
              ))}
            </ul>
          )}
          {steps.length > 0 && <div className="mt-3 border-t border-slate-100 pt-2">{stepList}</div>}
        </details>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
        <span>
          AI-generated {investigation!.trigger === 'auto' ? 'automatically ' : ''}on {when(investigation!.completed_at ?? investigation!.created_at)}. Check before acting.
        </span>
        <button type="button" onClick={start} disabled={starting} className="font-medium text-indigo-700 hover:underline disabled:opacity-60">
          {starting ? 'Starting…' : 'Investigate again'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
