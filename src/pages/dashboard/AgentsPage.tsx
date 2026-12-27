// AI agents workspace, in tabs: an inbox for everything the agents propose or
// point out, the agents themselves (on/off, Run now, Preview), the analyst,
// automatic actions and a log of what they did. The open tab is in ?view=.
// Agents only file items here. Nothing in the workspace changes until a member
// approves, and the change then runs with that member's own permissions —
// except the few low-risk actions an admin switches to automatic, which can
// be undone for 24 hours.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { addToast } from '../../hooks/useToast';
import { timeAgo } from '../../hooks/useDataFreshness';
import { decideInvestigationAction } from '../../services/aiAssist';
import AnalystBriefs from './components/AnalystBriefs';
import {
  AGENTS, AGENT_NAME, AUTO_KINDS, countInbox, loadAgentSettings, loadInbox, loadRuns, previewAgent, runAgentNow, setAgentEnabled, setAutonomy, undoAgentAction,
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
const PRIORITY_DOT: Record<string, string> = { critical: 'bg-red-500', high: 'bg-orange-500', medium: 'bg-amber-500', low: 'bg-slate-400' };
const PRIORITY_RAIL: Record<string, string> = {
  critical: 'from-red-500 to-red-400', high: 'from-orange-500 to-amber-400', medium: 'from-amber-400 to-amber-300', low: 'from-slate-300 to-slate-200',
};
const AGENT_ICON: Record<string, string> = Object.fromEntries(AGENTS.map((a) => [a.key, a.icon]));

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

const BTN_PRIMARY = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-cyan-700 px-4 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(8,145,178,.9)] transition-colors hover:bg-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-50';
const BTN_DARK = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-gray-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-50';
const BTN_GHOST = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-50';
const BTN_SMALL = 'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3.5 text-[13px] font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-50';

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
      className={`relative h-6 w-11 shrink-0 rounded-full transition-all duration-300 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${on ? 'bg-gradient-to-r from-cyan-500 to-cyan-700 shadow-[0_0_14px_-2px_rgba(34,211,238,.7)]' : 'bg-gray-300'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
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
    <li className="agent-card overflow-hidden">
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${PRIORITY_RAIL[item.priority] ?? PRIORITY_RAIL.low}`} />
      <div className="p-4 pl-5 sm:p-5 sm:pl-6">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-gray-900 text-cyan-300" aria-hidden="true">
            <i className={`${AGENT_ICON[item.agent] ?? 'ri-sparkling-2-line'} text-sm`} />
          </span>
          <span className="font-semibold text-gray-900">{AGENT_NAME[item.agent] ?? item.agent}</span>
          <span className="text-gray-300" aria-hidden="true">/</span>
          <span className="text-gray-600">{KIND_LABEL[item.kind] ?? item.kind}</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium capitalize ring-1 ${PRIORITY_STYLE[item.priority] ?? PRIORITY_STYLE.low}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[item.priority] ?? PRIORITY_DOT.low}`} />
            {item.priority}
          </span>
          {item.auto_executed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800 ring-1 ring-cyan-200">
              <i aria-hidden="true" className="ri-flashlight-line" />Done automatically
            </span>
          )}
          <span className="ml-auto tabular-nums text-gray-500">{timeAgo(item.created_at)}</span>
        </div>
        <h3 className="mt-3 text-base font-semibold leading-snug tracking-[-0.01em] text-gray-900">{item.title}</h3>
        {item.description && <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-gray-700">{item.description}</p>}
        {item.rationale && (
          <div className="mt-3 rounded-xl bg-gray-50 px-3.5 py-2.5 text-sm leading-6 text-gray-700 ring-1 ring-inset ring-gray-100">
            <span className="mr-1 inline-flex items-center gap-1 font-semibold text-gray-900">
              <i aria-hidden="true" className={isNotice ? 'ri-lightbulb-flash-line text-cyan-700' : 'ri-git-branch-line text-cyan-700'} />
              {isNotice ? 'Suggestion:' : 'Why:'}
            </span>
            {item.rationale}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {decided ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
                <i aria-hidden="true" className={item.status === 'approved' && !item.undone_at ? 'ri-checkbox-circle-line text-emerald-600' : 'ri-close-circle-line text-gray-400'} />
                {item.undone_at ? 'Undone' : item.auto_executed && item.status === 'approved' ? 'Carried out automatically'
                  : item.status === 'approved' ? (isNotice ? 'Read' : 'Approved') : item.status === 'dismissed' ? (isNotice ? 'Dismissed' : 'Rejected') : 'Failed'}
                {item.undone_at ? ` ${timeAgo(item.undone_at)}` : item.decided_at ? ` ${timeAgo(item.decided_at)}` : ''}
              </span>
              {canUndo && (
                <button type="button" onClick={undo} disabled={busy !== null} className={BTN_GHOST}>
                  <i aria-hidden="true" className="ri-arrow-go-back-line" />
                  {busy === 'undo' ? 'Undoing…' : `Undo (until ${new Date(item.undo_until!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`}
                </button>
              )}
            </>
          ) : isNotice ? (
            <button type="button" onClick={() => decide('approve')} disabled={busy !== null} className={BTN_DARK}>
              {busy ? 'Saving…' : 'Got it'}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => decide('approve')} disabled={busy !== null} className={BTN_PRIMARY}>
                <i aria-hidden="true" className="ri-check-line" />
                {busy === 'approve' ? 'Approving…' : 'Approve'}
              </button>
              <button type="button" onClick={() => decide('dismiss')} disabled={busy !== null} className={BTN_GHOST}>
                {busy === 'dismiss' ? 'Rejecting…' : 'Reject'}
              </button>
            </>
          )}
          {link && (
            <Link to={link.to} className="group ml-auto inline-flex min-h-[40px] items-center gap-1 text-sm font-medium text-cyan-700 hover:text-cyan-800">
              {link.label}
              <i aria-hidden="true" className="ri-arrow-right-up-line transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

const RUN_DOT: Record<string, string> = { failed: 'bg-red-500', running: 'bg-cyan-500 animate-pulse', completed: 'bg-emerald-500' };

function RunRow({ run }: { run: AgentRun }) {
  const [open, setOpen] = useState(false);
  const summary = run.status === 'failed'
    ? `Failed: ${run.error ?? 'unknown error'}`
    : run.status === 'running' ? 'Running…'
    : run.report?.summary ?? run.report?.headline ?? 'Completed';
  return (
    <li className="relative pb-4 pl-6 last:pb-0">
      <span aria-hidden="true" className={`absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${RUN_DOT[run.status] ?? 'bg-emerald-500'}`} />
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600">
        <span className="text-sm font-semibold text-gray-900">{AGENT_NAME[run.agent] ?? run.agent}</span>
        <span className="text-xs tabular-nums text-gray-500">{TRIGGER_LABEL[run.trigger] ?? run.trigger} · {timeAgo(run.created_at)}</span>
        {run.steps?.length > 0 && (
          <i aria-hidden="true" className={`ri-arrow-down-s-line ml-auto text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
        <span className={`basis-full text-[13px] leading-5 ${run.status === 'failed' ? 'text-red-700' : 'text-gray-600'}`}>{summary}</span>
      </button>
      {open && run.steps?.length > 0 && (
        <ol className="theme-static mt-2 space-y-1 rounded-xl bg-gray-900 p-3 font-mono text-[12px] leading-5 text-gray-300">
          {run.steps.map((s, i) => (
            <li key={i} className="flex gap-2"><span aria-hidden="true" className="text-cyan-400">›</span><span>{s.summary}</span></li>
          ))}
        </ol>
      )}
    </li>
  );
}

function DeckStat({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon: string }) {
  return (
    <div className="agent-tile">
      <p className="flex items-center gap-1.5 text-xs font-medium text-white/55">
        <i aria-hidden="true" className={`${icon} text-cyan-300`} />{label}
      </p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-white">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-white/45">{hint}</p>}
    </div>
  );
}

type View = 'inbox' | 'agents' | 'analyst' | 'automation' | 'activity';
const VIEWS: { key: View; label: string; icon: string }[] = [
  { key: 'inbox', label: 'Inbox', icon: 'ri-inbox-2-line' },
  { key: 'agents', label: 'Agents', icon: 'ri-robot-2-line' },
  { key: 'analyst', label: 'Ask the analyst', icon: 'ri-user-search-line' },
  { key: 'automation', label: 'Automation', icon: 'ri-flashlight-line' },
  { key: 'activity', label: 'Activity', icon: 'ri-pulse-line' },
];
const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;

function scheduleText(key: AgentKey, on: boolean) {
  if (key === 'investigator') return on ? 'On new high and critical alerts' : 'From any alert, by hand';
  if (key === 'analyst') return on ? 'Scheduled briefs' : 'One-off questions only';
  return on ? 'Every hour' : 'Paused';
}

function SectionIntro({ eyebrow, title, children, action }: { eyebrow: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-2xl">
        <p className="agent-label">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-gray-900">{title}</h2>
        {children && <p className="mt-1.5 text-sm leading-6 text-gray-600">{children}</p>}
      </div>
      {action}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${active ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 ring-1 ring-inset ring-gray-200 hover:bg-gray-50'}`}>
      {children}
    </button>
  );
}

export default function AgentsPage() {
  const { organizationId, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const view: View = (VIEWS.some((v) => v.key === params.get('view')) ? params.get('view') : 'inbox') as View;
  const setView = (v: View) => setParams(v === 'inbox' ? {} : { view: v }, { replace: true });

  const [tab, setTab] = useState<'proposed' | 'decided'>('proposed');
  const [pendingItems, setPendingItems] = useState<InboxItem[]>([]);
  const [decidedItems, setDecidedItems] = useState<InboxItem[]>([]);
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
  const [pendingCount, setPendingCount] = useState(0);
  const [savingAuto, setSavingAuto] = useState<string | null>(null);
  const [agentFilter, setAgentFilter] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<string | null>(null);
  const [activityAgent, setActivityAgent] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      const [pending, decided, r, s, manage, auto, pendingN] = await Promise.all([
        loadInbox(organizationId, 'proposed'),
        tab === 'decided' ? loadInbox(organizationId, 'decided') : Promise.resolve(null),
        loadRuns(organizationId),
        loadAgentSettings(organizationId),
        supabase.rpc('ss_can_manage_integrations', { target_org: organizationId }),
        supabase.from('ai_investigation_actions').select('id', { count: 'exact', head: true })
          .eq('organization_id', organizationId).eq('auto_executed', true).is('undone_at', null)
          .gte('decided_at', new Date(Date.now() - 86_400_000).toISOString()),
        countInbox(organizationId),
      ]);
      setAutoRecent(auto.count ?? 0);
      setPendingCount(pendingN);
      setPendingItems(pending);
      if (decided) setDecidedItems(decided);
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

  const activeCount = AGENTS.filter((a) => isOn(a.key)).length;
  const aiOff = !!settings && !settings.enabled;
  const lastRun = runs[0];
  const status = !settings ? 'Connecting…'
    : aiOff ? 'AI is off for this organization'
    : activeCount ? `${activeCount} of ${AGENTS.length} agents on watch` : 'All agents are paused';

  const inbox = tab === 'proposed' ? pendingItems : decidedItems;
  const shown = inbox.filter((i) => (!agentFilter || i.agent === agentFilter) && (!priorityFilter || i.priority === priorityFilter));
  const inboxAgents = [...new Set(inbox.map((i) => i.agent))];
  const waitingFor = (key: string) => pendingItems.filter((i) => i.agent === key).length;
  const byPriority = PRIORITIES.map((p) => ({ p, n: pendingItems.filter((i) => i.priority === p).length }));
  const maxPriority = Math.max(1, ...byPriority.map((b) => b.n));
  const autoOnCount = AUTO_KINDS.filter((k) => settings?.autonomy?.[k.kind]?.mode === 'auto').length;
  const shownRuns = runs.filter((r) => !activityAgent || r.agent === activityAgent);

  const counts: Partial<Record<View, string>> = {
    inbox: pendingCount ? String(pendingCount) : undefined,
    agents: `${aiOff ? 0 : activeCount}/${AGENTS.length}`,
    automation: autoOnCount ? `${autoOnCount} on` : undefined,
  };

  return (
    <div className="mx-auto max-w-7xl">
      {/* Command deck */}
      <section className="theme-static agent-deck p-5 sm:p-7" aria-labelledby="agents-title">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,620px)] xl:items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-cyan-100" role="status">
              <span aria-hidden="true" className={`agent-live ${activeCount && !aiOff ? '' : 'agent-live--idle'}`} />
              {status}
            </p>
            <h1 id="agents-title" className="mt-4 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-white sm:text-[34px]">AI agents</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-white/60">
              Agents watch your workspace and file what they find. Nothing changes until someone approves it, and every step is in the audit log.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <DeckStat icon="ri-inbox-2-line" label="Waiting" value={String(pendingCount)} hint={pendingCount ? 'Need a decision' : 'All clear'} />
            <DeckStat icon="ri-flashlight-line" label="Automatic" value={String(autoRecent)} hint="Last 24 hours" />
            <DeckStat icon="ri-radar-line" label="On watch" value={`${aiOff ? 0 : activeCount}/${AGENTS.length}`} hint="Agents" />
            <DeckStat icon="ri-time-line" label="Last run" value={lastRun ? timeAgo(lastRun.created_at).replace(' ago', '') : '—'} hint={lastRun ? AGENT_NAME[lastRun.agent] ?? lastRun.agent : 'No runs yet'} />
          </div>
        </div>
      </section>

      {aiOff && (
        <div role="note" className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900">
          <i aria-hidden="true" className="ri-error-warning-line mt-0.5 text-base text-amber-600" />
          <p>
            AI is turned off for this organization, so no agents run. An admin can turn it on in{' '}
            <Link to="/dashboard/organization" className="font-semibold underline underline-offset-2">Organization settings</Link>.
          </p>
        </div>
      )}

      {/* Workspace navigation */}
      <div className="agent-tabs sticky -top-4 z-20 -mx-4 px-4 pt-4 sm:-top-6 sm:-mx-6 sm:px-6 sm:pt-6 lg:-top-8 lg:-mx-8 lg:px-8 lg:pt-8">
        <div role="tablist" aria-label="Agent workspace" className="flex gap-1 overflow-x-auto">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" role="tab" id={`tab-${v.key}`} aria-selected={view === v.key} aria-controls={`panel-${v.key}`}
              onClick={() => setView(v.key)} className="agent-tab" data-active={view === v.key}>
              <i aria-hidden="true" className={v.icon} />
              {v.label}
              {counts[v.key] && <span className="agent-tab__count">{counts[v.key]}</span>}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`} className="pt-6">
        {view === 'inbox' && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section aria-label="Inbox items">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex rounded-full bg-gray-100 p-1 text-sm ring-1 ring-inset ring-gray-200" role="group" aria-label="Show">
                  {(['proposed', 'decided'] as const).map((t) => (
                    <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setAgentFilter(null); setPriorityFilter(null); }}
                      className={`min-h-[34px] rounded-full px-4 font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 ${tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                      {t === 'proposed' ? `Needs a decision${pendingCount ? ` · ${pendingCount}` : ''}` : 'Decided'}
                    </button>
                  ))}
                </div>
                {inbox.length > 0 && (
                  <p className="text-xs tabular-nums text-gray-500">{shown.length === inbox.length ? `${inbox.length} item${inbox.length === 1 ? '' : 's'}` : `${shown.length} of ${inbox.length} shown`}</p>
                )}
              </div>

              {inbox.length > 0 && (inboxAgents.length > 1 || new Set(inbox.map((i) => i.priority)).size > 1) && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Chip active={!agentFilter && !priorityFilter} onClick={() => { setAgentFilter(null); setPriorityFilter(null); }}>All</Chip>
                  {PRIORITIES.filter((p) => inbox.some((i) => i.priority === p)).map((p) => (
                    <Chip key={p} active={priorityFilter === p} onClick={() => setPriorityFilter(priorityFilter === p ? null : p)}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[p]}`} /><span className="capitalize">{p}</span>
                    </Chip>
                  ))}
                  {inboxAgents.length > 1 && <span aria-hidden="true" className="mx-1 h-5 w-px bg-gray-200" />}
                  {inboxAgents.length > 1 && inboxAgents.map((a) => (
                    <Chip key={a} active={agentFilter === a} onClick={() => setAgentFilter(agentFilter === a ? null : a)}>
                      <i aria-hidden="true" className={AGENT_ICON[a] ?? 'ri-sparkling-2-line'} />{AGENT_NAME[a] ?? a}
                    </Chip>
                  ))}
                </div>
              )}

              {tab === 'proposed' && autoRecent > 0 && (
                <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-50 to-white px-4 py-3 text-sm text-cyan-900">
                  <i aria-hidden="true" className="ri-flashlight-line text-cyan-700" />
                  The agents carried out {autoRecent} action{autoRecent === 1 ? '' : 's'} automatically in the last 24 hours.
                  <button type="button" onClick={() => setTab('decided')} className="font-semibold underline underline-offset-2">Review or undo</button>
                </p>
              )}

              {loading ? (
                <div className="mt-4 space-y-3" aria-label="Loading inbox">
                  {[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-[18px] bg-gray-100" />)}
                </div>
              ) : shown.length === 0 ? (
                <div className="agent-card mt-4 px-6 py-14 text-center">
                  <div aria-hidden="true" className="relative mx-auto grid h-16 w-16 place-items-center">
                    <span className="absolute inset-0 rounded-full border border-cyan-200" />
                    <span className="absolute inset-2.5 rounded-full border border-cyan-300/70" />
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-gray-900 text-cyan-300"><i className="ri-radar-line" /></span>
                  </div>
                  <p className="mt-4 font-semibold text-gray-900">
                    {inbox.length ? 'Nothing matches these filters' : tab === 'proposed' ? 'Nothing needs a decision' : 'No decisions yet'}
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-gray-600">
                    {inbox.length ? 'Clear the filters to see everything.'
                      : tab === 'proposed'
                        ? (activeCount ? 'Agents check your workspace every hour. New proposals and notices appear here.' : 'Switch on an agent and it will start filing what it finds here.')
                        : 'Approved and rejected items appear here.'}
                  </p>
                  {!inbox.length && tab === 'proposed' && !activeCount && (
                    <button type="button" onClick={() => setView('agents')} className={`${BTN_DARK} mt-5`}>
                      <i aria-hidden="true" className="ri-robot-2-line" />Set up agents
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {shown.map((item) => <InboxCard key={item.id} item={item} onDecided={load} />)}
                </ul>
              )}
            </section>

            <aside className="space-y-4" aria-label="Inbox summary">
              <div className="agent-card p-5">
                <h3 className="text-sm font-semibold text-gray-900">Waiting by priority</h3>
                <ul className="mt-3 space-y-2.5">
                  {byPriority.map(({ p, n }) => (
                    <li key={p}>
                      <button type="button" onClick={() => { setTab('proposed'); setPriorityFilter(priorityFilter === p ? null : p); }} disabled={!n}
                        className="group grid w-full grid-cols-[72px_minmax(0,1fr)_28px] items-center gap-3 rounded-md text-left text-sm disabled:cursor-default">
                        <span className="capitalize text-gray-700 group-enabled:group-hover:text-gray-900">{p}</span>
                        <span className="h-1.5 overflow-hidden rounded-full bg-gray-100">
                          <span className={`block h-full rounded-full ${PRIORITY_DOT[p]}`} style={{ width: `${(n / maxPriority) * 100}%` }} />
                        </span>
                        <span className="text-right tabular-nums text-gray-900">{n}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="agent-card p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Latest runs</h3>
                  <button type="button" onClick={() => setView('activity')} className="text-xs font-medium text-cyan-700 hover:text-cyan-800">See all</button>
                </div>
                {runs.length === 0 ? (
                  <p className="mt-3 text-sm text-gray-600">No agent runs yet.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {runs.slice(0, 5).map((r) => (
                      <li key={r.id} className="flex items-start gap-2.5">
                        <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${RUN_DOT[r.status] ?? 'bg-emerald-500'}`} />
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-gray-900">{AGENT_NAME[r.agent] ?? r.agent}</p>
                          <p className="truncate text-xs text-gray-500">{timeAgo(r.created_at)} · {r.status === 'failed' ? 'Failed' : r.report?.summary ?? r.report?.headline ?? 'Completed'}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="theme-static rounded-2xl bg-gray-900 p-5 text-sm text-gray-300">
                <p className="flex items-center gap-2 font-semibold text-white"><i aria-hidden="true" className="ri-shield-check-line text-cyan-300" />You stay in control</p>
                <p className="mt-2 leading-6">Approved changes run with your own permissions. Automatic actions can be undone for 24 hours.</p>
              </div>
            </aside>
          </div>
        )}

        {view === 'agents' && (
          <section aria-label="Agents">
            <SectionIntro eyebrow="Your agents" title={`${aiOff ? 0 : activeCount} of ${AGENTS.length} on watch`}>
              Each agent looks after one part of the workspace. Switch one on and it starts filing what it finds in the inbox.
              {!canManage && ' Only admins and managers can switch agents on or off.'}
            </SectionIntro>
            <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {AGENTS.map((a) => {
                const on = isOn(a.key);
                const last = runs.find((r) => r.agent === a.key);
                const waiting = waitingFor(a.key);
                return (
                  <li key={a.key} id={`agent-${a.key}`} data-on={on} className="agent-card flex flex-col p-5">
                    <div className="flex items-start gap-3">
                      <div className="agent-glyph" data-on={on}><i aria-hidden="true" className={a.icon} /></div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15px] font-semibold text-gray-900">{a.name}</h3>
                        <p className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium ${on ? 'text-cyan-700' : 'text-gray-500'}`}>
                          <span aria-hidden="true" className={`agent-live ${on ? '' : 'agent-live--idle'}`} style={{ width: 6, height: 6 }} />
                          {on ? 'On watch' : 'Off'}
                        </p>
                      </div>
                      <Switch
                        on={on}
                        label={a.key === 'investigator' ? 'Investigate new high and critical alerts automatically'
                          : a.key === 'analyst' ? 'Run scheduled analyst briefs' : `Run ${a.name} every hour`}
                        disabled={!canManage || !settings?.enabled || saving !== null}
                        onChange={() => toggle(a.key)}
                      />
                    </div>
                    <p className="mt-3 flex-1 text-[13px] leading-6 text-gray-600">{a.description}</p>
                    <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-gray-100 text-xs ring-1 ring-gray-100">
                      <div className="bg-white p-3"><dt className="text-gray-500">Runs</dt><dd className="mt-0.5 font-medium text-gray-900">{scheduleText(a.key, on)}</dd></div>
                      <div className="bg-white p-3"><dt className="text-gray-500">AI requests</dt><dd className="mt-0.5 font-medium text-gray-900">{a.usesAi ? (a.key === 'analyst' ? 'One per report' : 'One per run') : 'None'}</dd></div>
                      <div className="bg-white p-3"><dt className="text-gray-500">Last run</dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-gray-900">
                          {last && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${RUN_DOT[last.status] ?? 'bg-emerald-500'}`} />}
                          {last ? timeAgo(last.created_at) : 'Never'}
                        </dd>
                      </div>
                      <div className="bg-white p-3"><dt className="text-gray-500">Waiting</dt>
                        <dd className="mt-0.5 font-medium text-gray-900">
                          {waiting ? (
                            <button type="button" className="text-cyan-700 hover:underline" onClick={() => { setTab('proposed'); setAgentFilter(a.key); setPriorityFilter(null); setView('inbox'); }}>
                              {waiting} item{waiting === 1 ? '' : 's'}
                            </button>
                          ) : 'Nothing'}
                        </dd>
                      </div>
                    </dl>
                    {a.runnable && canManage && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {on && (
                          <button type="button" onClick={() => runNow(a.key)} disabled={running !== null} className={BTN_SMALL}>
                            <i aria-hidden="true" className={running === a.key ? 'ri-loader-4-line animate-spin' : 'ri-play-line'} />
                            {running === a.key ? 'Running…' : 'Run now'}
                          </button>
                        )}
                        <button type="button" onClick={() => showPreview(a.key)} disabled={previewing !== null} className={BTN_SMALL}>
                          <i aria-hidden="true" className={previewing === a.key ? 'ri-loader-4-line animate-spin' : 'ri-eye-line'} />
                          {previewing === a.key ? 'Checking…' : 'Preview'}
                        </button>
                      </div>
                    )}
                    {a.key === 'analyst' && (
                      <button type="button" onClick={() => setView('analyst')} className="mt-4 inline-flex items-center gap-1 self-start text-sm font-medium text-cyan-700 hover:text-cyan-800">
                        Ask the analyst<i aria-hidden="true" className="ri-arrow-right-line" />
                      </button>
                    )}
                    {preview?.agent === a.key && (
                      <div className="theme-static mt-4 rounded-xl bg-gray-900 p-3.5 text-xs text-gray-300 ring-1 ring-white/5" role="region" aria-label={`${a.name} preview`}>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-white">
                            <span className="mr-1.5 rounded bg-cyan-400/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">DRY RUN</span>
                            {preview.findings.length
                              ? `Would file ${preview.findings.length} new item${preview.findings.length === 1 ? '' : 's'}:`
                              : 'Nothing new to file right now.'}
                            {preview.alreadyFiled ? ` (${preview.alreadyFiled} already in the inbox.)` : ''}
                          </p>
                          <button type="button" onClick={() => setPreview(null)} aria-label="Close preview" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-white/10 hover:text-white">
                            <i aria-hidden="true" className="ri-close-line" />
                          </button>
                        </div>
                        {preview.findings.length > 0 && (
                          <ul className="mt-2.5 space-y-1.5 leading-5">
                            {preview.findings.slice(0, 8).map((f, i) => (
                              <li key={i} className="flex gap-2"><span aria-hidden="true" className="text-cyan-400">›</span><span>{f.title}</span></li>
                            ))}
                            {preview.findings.length > 8 && <li className="pl-4 text-gray-400">…and {preview.findings.length - 8} more</li>}
                          </ul>
                        )}
                        <p className="mt-2.5 text-gray-400">Nothing was filed or changed.</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {view === 'analyst' && organizationId && (
          <div className="mx-auto max-w-3xl">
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

        {view === 'automation' && (
          <section aria-label="Automatic actions" className="mx-auto max-w-4xl">
            <SectionIntro eyebrow="Autonomy" title="Automatic actions">
              Let the agents carry out these low-risk actions without waiting for approval. Each one is logged with who allowed it, and anyone can undo it for 24 hours. Everything else always needs approval.
            </SectionIntro>
            <ul className="agent-card mt-5 divide-y divide-gray-100 overflow-hidden">
              {AUTO_KINDS.map((k) => {
                const on = settings?.autonomy?.[k.kind]?.mode === 'auto';
                const since = settings?.autonomy?.[k.kind]?.set_at;
                return (
                  <li key={k.kind} className="flex items-start justify-between gap-4 p-5">
                    <div className="flex min-w-0 gap-3">
                      <span className="agent-glyph" data-on={on} aria-hidden="true"><i className={on ? 'ri-flashlight-line' : 'ri-user-follow-line'} /></span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">{k.label}</p>
                        <p className="mt-1 text-[13px] leading-6 text-gray-600">{k.detail}</p>
                        <p className={`mt-1 text-xs font-medium ${on ? 'text-cyan-700' : 'text-gray-500'}`}>
                          {on ? `Automatic${since ? ` since ${timeAgo(since)}` : ''}` : 'Needs approval'}
                        </p>
                      </div>
                    </div>
                    <Switch on={on} label={`Carry out automatically: ${k.label}`} disabled={!canManage || savingAuto !== null}
                      onChange={async () => {
                        if (!organizationId) return;
                        setSavingAuto(k.kind);
                        try { await setAutonomy(organizationId, k.kind, !on); await load(); }
                        catch { addToast('Only admins can change automatic actions.', 'error'); }
                        finally { setSavingAuto(null); }
                      }} />
                  </li>
                );
              })}
            </ul>
            {autoRecent > 0 && (
              <button type="button" onClick={() => { setTab('decided'); setView('inbox'); }} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-cyan-700 hover:text-cyan-800">
                Review {autoRecent} automatic action{autoRecent === 1 ? '' : 's'} from the last 24 hours<i aria-hidden="true" className="ri-arrow-right-line" />
              </button>
            )}
          </section>
        )}

        {view === 'activity' && (
          <section aria-label="Activity" className="mx-auto max-w-4xl">
            <SectionIntro eyebrow="Run log" title="Activity">The latest agent runs. Open one to see each step it took.</SectionIntro>
            {runs.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Chip active={!activityAgent} onClick={() => setActivityAgent(null)}>All agents</Chip>
                {[...new Set(runs.map((r) => r.agent))].map((a) => (
                  <Chip key={a} active={activityAgent === a} onClick={() => setActivityAgent(activityAgent === a ? null : a)}>
                    <i aria-hidden="true" className={AGENT_ICON[a] ?? 'ri-sparkling-2-line'} />{AGENT_NAME[a] ?? a}
                  </Chip>
                ))}
              </div>
            )}
            <div className="agent-card mt-4 p-5 sm:p-6">
              {shownRuns.length === 0 ? (
                <p className="text-sm text-gray-600">No agent runs yet.</p>
              ) : (
                <ol className="relative before:absolute before:bottom-2 before:left-[4.5px] before:top-2 before:w-px before:bg-gray-200">
                  {shownRuns.map((r) => <RunRow key={r.id} run={r} />)}
                </ol>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
