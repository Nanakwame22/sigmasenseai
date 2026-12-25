// AI agents: one inbox for everything the agents propose or point out, the
// agents themselves (on/off, Run now) and a log of what they did.
// Agents only file items here. Nothing in the workspace changes until a member
// approves, and the change then runs with that member's own permissions —
// except the few low-risk actions an admin switches to automatic, which can
// be undone for 24 hours.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { addToast } from '../../hooks/useToast';
import { timeAgo } from '../../hooks/useDataFreshness';
import { decideInvestigationAction } from '../../services/aiAssist';
import AnalystBriefs from './components/AnalystBriefs';
import {
  AGENTS, AGENT_NAME, AUTO_KINDS, loadAgentSettings, loadInbox, loadRuns, previewAgent, runAgentNow, setAgentEnabled, setAutonomy, undoAgentAction,
  type AgentKey, type AgentRun, type AgentSettings, type InboxItem, type PreviewFinding,
} from '../../services/agents';

import { AGENT_INBOX_CHANGED } from '../../services/agents';
export { AGENT_INBOX_CHANGED };

const PRIORITY_STYLE: Record<string, string> = {
  critical: 'bg-red-50 text-red-800 ring-red-200',
  high: 'bg-orange-50 text-orange-800 ring-orange-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  low: 'bg-slate-50 text-slate-700 ring-slate-200',
};

const KIND_LABEL: Record<string, string> = {
  notice: 'For your information',
  reopen_action_item: 'Proposes: reopen action item',
  create_action_item: 'Proposes: new action item',
  start_root_cause: 'Proposes: root-cause analysis',
  acknowledge_alert: 'Proposes: acknowledge alert',
  dismiss_alerts: 'Proposes: dismiss alerts',
  set_cpi_mapping: 'Proposes: CPI data source',
  advance_project_phase: 'Proposes: next project phase',
  create_control_plan: 'Proposes: control plan',
  reopen_project: 'Proposes: reopen project',
};

const TRIGGER_LABEL: Record<string, string> = { manual: 'Started by hand', auto: 'Automatic', scheduled: 'Scheduled' };

function subjectLink(item: InboxItem) {
  if (item.subject_table === 'action_items' || item.kind === 'reopen_action_item') return { to: '/dashboard/action-tracker', label: 'Open action tracker' };
  if (item.subject_table === 'alerts' || item.agent === 'investigator') return { to: '/dashboard/alerts', label: 'Open alerts' };
  if (item.kind === 'set_cpi_mapping') return { to: '/dashboard/cpi', label: 'Open CPI' };
  if (item.kind === 'create_control_plan' || item.subject_table === 'control_plan_items') return { to: '/dashboard/control', label: 'Open Control' };
  if (item.subject_table === 'dmaic_projects') return { to: '/dashboard/dmaic', label: 'Open DMAIC' };
  if (item.subject_table === 'metrics') return { to: '/dashboard/metrics', label: 'Open metrics' };
  return null;
}

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${on ? 'bg-cyan-600' : 'bg-gray-300'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

function InboxCard({ item, onDecided }: { item: InboxItem; onDecided: () => void }) {
  const [busy, setBusy] = useState<'approve' | 'dismiss' | 'undo' | null>(null);
  const canUndo = item.auto_executed && item.status === 'approved' && !item.undone_at && !!item.undo_until && Date.parse(item.undo_until) > Date.now();

  const undo = async () => {
    setBusy('undo');
    try {
      await undoAgentAction(item.id);
      addToast('Undone', 'success');
      window.dispatchEvent(new Event(AGENT_INBOX_CHANGED));
      onDecided();
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Could not undo it.', 'error');
    } finally {
      setBusy(null);
    }
  };
  const isNotice = item.kind === 'notice';
  const link = subjectLink(item);
  const decided = item.status !== 'proposed';

  const decide = async (decision: 'approve' | 'dismiss') => {
    setBusy(decision);
    try {
      const r = await decideInvestigationAction(item.id, decision);
      if (r.error) addToast(r.error, 'error');
      else {
        addToast(decision === 'dismiss' ? 'Proposal rejected' : isNotice ? 'Marked as read' : 'Approved and carried out', 'success');
        window.dispatchEvent(new Event(AGENT_INBOX_CHANGED));
        onDecided();
      }
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Could not save your decision.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-gray-900">{AGENT_NAME[item.agent] ?? item.agent}</span>
        <span className="text-gray-400" aria-hidden="true">·</span>
        <span className="text-gray-600">{KIND_LABEL[item.kind] ?? item.kind}</span>
        <span className={`rounded-full px-2 py-0.5 font-medium capitalize ring-1 ${PRIORITY_STYLE[item.priority] ?? PRIORITY_STYLE.low}`}>{item.priority}</span>
        {item.auto_executed && <span className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800 ring-1 ring-cyan-200">Done automatically</span>}
        <span className="ml-auto text-gray-500">{timeAgo(item.created_at)}</span>
      </div>
      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-gray-900">{item.title}</h3>
      {item.description && <p className="mt-1 whitespace-pre-line text-sm leading-6 text-gray-700">{item.description}</p>}
      {item.rationale && (
        <p className="mt-2 text-sm leading-6 text-gray-600">
          <span className="font-medium text-gray-800">{isNotice ? 'Suggestion: ' : 'Why: '}</span>
          {item.rationale}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {decided ? (
          <>
            <span className="text-sm text-gray-600">
              {item.undone_at ? 'Undone' : item.auto_executed && item.status === 'approved' ? 'Carried out automatically'
                : item.status === 'approved' ? (isNotice ? 'Read' : 'Approved') : item.status === 'dismissed' ? (isNotice ? 'Dismissed' : 'Rejected') : 'Failed'}
              {item.undone_at ? ` ${timeAgo(item.undone_at)}` : item.decided_at ? ` ${timeAgo(item.decided_at)}` : ''}
            </span>
            {canUndo && (
              <button type="button" onClick={undo} disabled={busy !== null}
                className="min-h-[40px] rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                {busy === 'undo' ? 'Undoing…' : `Undo (until ${new Date(item.undo_until!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`}
              </button>
            )}
          </>
        ) : isNotice ? (
          <button type="button" onClick={() => decide('approve')} disabled={busy !== null}
            className="min-h-[40px] rounded-lg bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {busy ? 'Saving…' : 'Got it'}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => decide('approve')} disabled={busy !== null}
              className="min-h-[40px] rounded-lg bg-cyan-700 px-4 text-sm font-medium text-white hover:bg-cyan-800 disabled:opacity-50">
              {busy === 'approve' ? 'Approving…' : 'Approve'}
            </button>
            <button type="button" onClick={() => decide('dismiss')} disabled={busy !== null}
              className="min-h-[40px] rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
              {busy === 'dismiss' ? 'Rejecting…' : 'Reject'}
            </button>
          </>
        )}
        {link && (
          <Link to={link.to} className="ml-auto text-sm font-medium text-cyan-700 hover:text-cyan-800 hover:underline">
            {link.label}
          </Link>
        )}
      </div>
    </li>
  );
}

function RunRow({ run }: { run: AgentRun }) {
  const [open, setOpen] = useState(false);
  const summary = run.status === 'failed'
    ? `Failed: ${run.error ?? 'unknown error'}`
    : run.status === 'running' ? 'Running…'
    : run.report?.summary ?? run.report?.headline ?? 'Completed';
  return (
    <li className="py-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 text-left">
        <span className="text-sm font-medium text-gray-900">{AGENT_NAME[run.agent] ?? run.agent}</span>
        <span className="text-xs text-gray-500">{TRIGGER_LABEL[run.trigger] ?? run.trigger} · {timeAgo(run.created_at)}</span>
        <span className={`basis-full text-sm sm:basis-auto sm:flex-1 ${run.status === 'failed' ? 'text-red-700' : 'text-gray-700'}`}>{summary}</span>
        {run.steps?.length > 0 && (
          <i aria-hidden="true" className={`ri-arrow-down-s-line text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
      </button>
      {open && run.steps?.length > 0 && (
        <ol className="mt-2 space-y-1 border-l-2 border-gray-100 pl-4 text-sm text-gray-600">
          {run.steps.map((s, i) => <li key={i}>{s.summary}</li>)}
        </ol>
      )}
    </li>
  );
}

export default function AgentsPage() {
  const { organizationId, user } = useAuth();
  const [tab, setTab] = useState<'proposed' | 'decided'>('proposed');
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AgentKey | null>(null);
  const [saving, setSaving] = useState<AgentKey | null>(null);
  const [preview, setPreview] = useState<{ agent: AgentKey; findings: PreviewFinding[]; alreadyFiled: number } | null>(null);
  const [previewing, setPreviewing] = useState<AgentKey | null>(null);
  const [autoRecent, setAutoRecent] = useState(0);
  const [savingAuto, setSavingAuto] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      const [items, r, s, manage, auto] = await Promise.all([
        loadInbox(organizationId, tab),
        loadRuns(organizationId),
        loadAgentSettings(organizationId),
        supabase.rpc('ss_can_manage_integrations', { target_org: organizationId }),
        supabase.from('ai_investigation_actions').select('id', { count: 'exact', head: true })
          .eq('organization_id', organizationId).eq('auto_executed', true).is('undone_at', null)
          .gte('decided_at', new Date(Date.now() - 86_400_000).toISOString()),
      ]);
      setAutoRecent(auto.count ?? 0);
      setInbox(items);
      setRuns(r);
      setSettings(s);
      setCanManage(manage.data === true);
      setError(null);
    } catch {
      setError('Could not load the agent inbox.');
    } finally {
      setLoading(false);
    }
  }, [organizationId, tab]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const isOn = (key: AgentKey) =>
    !!settings && settings.enabled && (key === 'investigator' ? settings.auto_investigate : settings.agents[key] === true);

  const toggle = async (key: AgentKey) => {
    if (!organizationId || !settings) return;
    setSaving(key);
    try {
      await setAgentEnabled(organizationId, key, !isOn(key));
      await load();
    } catch {
      addToast('Could not change the agent.', 'error');
    } finally {
      setSaving(null);
    }
  };

  const runNow = async (key: AgentKey) => {
    setRunning(key);
    try {
      const filed = await runAgentNow(key);
      addToast(filed ? `Filed ${filed} new item${filed === 1 ? '' : 's'} in the inbox` : 'Nothing new to report', 'success');
      window.dispatchEvent(new Event(AGENT_INBOX_CHANGED));
      setTab('proposed');
      await load();
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Could not run the agent.', 'error');
    } finally {
      setRunning(null);
    }
  };

  const showPreview = async (key: AgentKey) => {
    setPreviewing(key);
    try {
      const r = await previewAgent(key);
      setPreview({ agent: key, findings: r.findings, alreadyFiled: r.already_filed });
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Could not preview the agent.', 'error');
    } finally {
      setPreviewing(null);
    }
  };

  const pending = tab === 'proposed' ? inbox.length : null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">AI agents</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Agents watch your workspace and file what they find here. They only propose: nothing changes until someone approves it, and
          approved changes run with that person&rsquo;s own permissions and are recorded in the audit log.
        </p>
      </header>

      {settings && !settings.enabled && (
        <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          AI is turned off for this organization, so no agents run. An admin can turn it on in{' '}
          <Link to="/dashboard/organization" className="font-medium underline">Organization settings</Link>.
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="inbox-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="inbox-heading" className="text-lg font-semibold text-gray-900">
              Inbox{pending ? <span className="ml-2 rounded-full bg-cyan-700 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">{pending}</span> : null}
            </h2>
            <div className="flex rounded-full bg-gray-100 p-1 text-sm" role="tablist" aria-label="Inbox">
              {(['proposed', 'decided'] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                  className={`rounded-full px-4 py-1.5 font-medium transition-colors ${tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                  {t === 'proposed' ? 'Needs a decision' : 'Decided'}
                </button>
              ))}
            </div>
          </div>

          {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
          {tab === 'proposed' && autoRecent > 0 && (
            <p className="mt-4 rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-900">
              The agents carried out {autoRecent} action{autoRecent === 1 ? '' : 's'} automatically in the last 24 hours.{' '}
              <button type="button" onClick={() => setTab('decided')} className="font-medium underline">Review or undo</button>
            </p>
          )}

          {loading ? (
            <div className="mt-4 space-y-3" aria-label="Loading inbox">
              {[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-gray-100" />)}
            </div>
          ) : inbox.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-gray-300 px-6 py-10 text-center">
              <p className="font-medium text-gray-900">{tab === 'proposed' ? 'Nothing needs a decision' : 'No decisions yet'}</p>
              <p className="mt-1 text-sm text-gray-600">
                {tab === 'proposed'
                  ? 'Agents check your workspace every hour. New proposals and notices appear here.'
                  : 'Approved and rejected items appear here.'}
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {inbox.map((item) => <InboxCard key={item.id} item={item} onDecided={load} />)}
            </ul>
          )}

          {organizationId && (
            <div className="mt-8">
              <AnalystBriefs
                orgId={organizationId}
                userId={user?.id ?? null}
                canManage={canManage}
                analystOn={isOn('analyst')}
                aiEnabled={settings?.enabled !== false}
                onStarted={() => {
                  // The report lands in a minute or two; refresh then.
                  window.setTimeout(() => { window.dispatchEvent(new Event(AGENT_INBOX_CHANGED)); setTab('proposed'); load(); }, 60_000);
                  load();
                }}
              />
            </div>
          )}
        </section>

        <aside className="space-y-8">
          <section aria-labelledby="agents-heading">
            <h2 id="agents-heading" className="text-lg font-semibold text-gray-900">Agents</h2>
            <ul className="mt-4 space-y-3">
              {AGENTS.map((a) => {
                const on = isOn(a.key);
                const last = runs.find((r) => r.agent === a.key);
                return (
                  <li key={a.key} className="rounded-xl border border-gray-200 bg-white p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-50 ring-1 ring-cyan-100">
                        <i aria-hidden="true" className={`${a.icon} text-lg text-cyan-700`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-gray-900">{a.name}</h3>
                          <Switch
                            on={on}
                            label={a.key === 'investigator' ? 'Investigate new high and critical alerts automatically'
                              : a.key === 'analyst' ? 'Run scheduled analyst briefs' : `Run ${a.name} every hour`}
                            disabled={!canManage || !settings?.enabled || saving !== null}
                            onChange={() => toggle(a.key)}
                          />
                        </div>
                        <p className="mt-1 text-xs leading-5 text-gray-600">{a.description}</p>
                        <p className="mt-2 text-xs text-gray-500">
                          {a.key === 'investigator'
                            ? (on ? 'Runs on new high and critical alerts. ' : 'Run it from any alert. ')
                            : a.key === 'analyst'
                              ? (on ? 'Answers scheduled briefs. ' : 'Off: one-off questions still work; scheduled briefs wait. ')
                              : (on ? 'Runs every hour. ' : 'Off. ')}
                          {a.key === 'analyst' ? 'Each report uses one AI request.' : null}
                          {a.key === 'analyst' ? null : a.usesAi ? 'Each run uses one AI request.' : 'Uses no AI requests.'}
                          {last ? ` Last run ${timeAgo(last.created_at)}.` : ''}
                        </p>
                        {a.runnable && canManage && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {on && (
                              <button type="button" onClick={() => runNow(a.key)} disabled={running !== null}
                                className="min-h-[36px] rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                                {running === a.key ? 'Running…' : 'Run now'}
                              </button>
                            )}
                            <button type="button" onClick={() => showPreview(a.key)} disabled={previewing !== null}
                              className="min-h-[36px] rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                              {previewing === a.key ? 'Checking…' : 'Preview'}
                            </button>
                          </div>
                        )}
                        {preview?.agent === a.key && (
                          <div className="mt-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium text-gray-900">
                                {preview.findings.length
                                  ? `Would file ${preview.findings.length} new item${preview.findings.length === 1 ? '' : 's'}:`
                                  : 'Nothing new to file right now.'}
                                {preview.alreadyFiled ? ` (${preview.alreadyFiled} already in the inbox.)` : ''}
                              </p>
                              <button type="button" onClick={() => setPreview(null)} aria-label="Close preview" className="text-gray-500 hover:text-gray-800">
                                <i aria-hidden="true" className="ri-close-line" />
                              </button>
                            </div>
                            {preview.findings.length > 0 && (
                              <ul className="mt-2 list-disc space-y-1 pl-4">
                                {preview.findings.slice(0, 8).map((f, i) => <li key={i}>{f.title}</li>)}
                                {preview.findings.length > 8 && <li>…and {preview.findings.length - 8} more</li>}
                              </ul>
                            )}
                            <p className="mt-2 text-gray-500">Nothing was filed or changed.</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {!canManage && <p className="mt-3 text-xs text-gray-500">Only admins and managers can switch agents on or off.</p>}
          </section>

          <section aria-labelledby="autonomy-heading">
            <h2 id="autonomy-heading" className="text-lg font-semibold text-gray-900">Automatic actions</h2>
            <p className="mt-1 text-sm text-gray-600">
              Let the agents carry out these low-risk actions without waiting for approval. Each one is logged with who allowed it, and anyone can undo it for 24 hours. Everything else always needs approval.
            </p>
            <ul className="mt-3 space-y-3">
              {AUTO_KINDS.map((k) => {
                const on = settings?.autonomy?.[k.kind]?.mode === 'auto';
                const since = settings?.autonomy?.[k.kind]?.set_at;
                return (
                  <li key={k.kind} className="rounded-xl border border-gray-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900">{k.label}</p>
                        <p className="mt-1 text-xs leading-5 text-gray-600">{k.detail}</p>
                        <p className="mt-1 text-xs text-gray-500">{on ? `Automatic${since ? ` since ${timeAgo(since)}` : ''}` : 'Needs approval'}</p>
                      </div>
                      <Switch on={on} label={`Carry out automatically: ${k.label}`} disabled={!canManage || savingAuto !== null}
                        onChange={async () => {
                          if (!organizationId) return;
                          setSavingAuto(k.kind);
                          try { await setAutonomy(organizationId, k.kind, !on); await load(); }
                          catch { addToast('Only admins can change automatic actions.', 'error'); }
                          finally { setSavingAuto(null); }
                        }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="activity-heading">
            <h2 id="activity-heading" className="text-lg font-semibold text-gray-900">Activity</h2>
            {runs.length === 0 ? (
              <p className="mt-3 text-sm text-gray-600">No agent runs yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-100">
                {runs.map((r) => <RunRow key={r.id} run={r} />)}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
