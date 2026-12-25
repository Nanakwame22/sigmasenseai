// SigmaSense agents: the shared inbox (proposals and notices from every
// agent), the run log, per-agent switches and "Run now".
//
// Agents only file items. Approving one goes through ai-assist's
// decide_action, which carries it out with the member's own permissions.
import { supabase } from '../lib/supabase';
import { activeOrgHeaders } from '../lib/activeOrganization';

export type AgentKey = 'investigator' | 'follow_through' | 'triage' | 'data_steward' | 'project_copilot' | 'early_warning' | 'sustain' | 'analyst';

export interface AgentInfo {
  key: AgentKey;
  name: string;
  description: string;
  icon: string;
  /** Uses AI requests (counts against the daily limit). */
  usesAi: boolean;
  /** Can be started from the Agents page (run-agents). */
  runnable: boolean;
}

/** Agents available today, in the order the page shows them. */
export const AGENTS: AgentInfo[] = [
  {
    key: 'follow_through',
    name: 'Follow-through',
    description: 'Flags overdue action items, and three weeks after an item is completed checks whether its metric actually improved. Proposes reopening fixes that did not work.',
    icon: 'ri-loop-right-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'triage',
    name: 'Alert triage',
    description: 'Sorts open alerts: spots stale ones whose data stopped, likely bad data, duplicates on the same metric, and alerts on several metrics that are probably one issue. Proposes dismissals for you to approve.',
    icon: 'ri-filter-3-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'data_steward',
    name: 'Data steward',
    description: 'Watches the data itself: tells you when a feed stops or a metric never receives data, catches unit mix-ups, and proposes which of your metrics should feed each CPI input.',
    icon: 'ri-database-2-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'project_copilot',
    name: 'Project co-pilot',
    description: 'Keeps DMAIC projects moving: lists what each project’s current phase still needs, checks its baseline and target against real data, proposes moving it on when a phase is done, and flags projects closed without results.',
    icon: 'ri-compass-3-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'early_warning',
    name: 'Early warning',
    description: 'Watches live metrics for steady trends that will cross a limit soon, and for sustained shifts to the bad side, so you can act before an alert fires. Proposes an action item when a crossing is close.',
    icon: 'ri-radar-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'sustain',
    name: 'Sustain',
    description: 'Keeps improvement gains from slipping. When a project reaches Control, proposes a control plan with limits from real data and a reaction plan, checks every month for six months that the metric is holding, and proposes reopening the project if it slips.',
    icon: 'ri-shield-check-line',
    usesAi: false,
    runnable: true,
  },
  {
    key: 'analyst',
    name: 'Delegated analyst',
    description: 'Hand it a question, once or on a schedule (“every Monday, what changed in ED flow and why?”). It works through your data in the background and files a written report in this inbox.',
    icon: 'ri-user-search-line',
    usesAi: true,
    runnable: false,
  },
  {
    key: 'investigator',
    name: 'Alert investigator',
    description: 'Investigates an alert: reads the metric history, data quality, related metrics and past alerts, writes a root-cause report and proposes actions.',
    icon: 'ri-search-eye-line',
    usesAi: true,
    runnable: false,
  },
];

export const AGENT_NAME: Record<string, string> = Object.fromEntries(AGENTS.map((a) => [a.key, a.name]));

export interface InboxItem {
  id: string;
  investigation_id: string;
  agent: string;
  kind: string;
  title: string;
  description: string;
  rationale: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'proposed' | 'approved' | 'dismissed' | 'failed' | 'superseded';
  subject_table: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  decided_at: string | null;
  /** Carried out by an agent under automatic mode, with an undo window. */
  auto_executed?: boolean;
  undo_until?: string | null;
  undone_at?: string | null;
}

export interface AgentRun {
  id: string;
  agent: string;
  trigger: 'manual' | 'auto' | 'scheduled';
  status: 'running' | 'completed' | 'failed';
  steps: Array<{ tool: string; summary: string; at: string }>;
  report: { headline?: string; summary?: string; filed?: number } | null;
  error: string | null;
  alert_id: string | null;
  created_at: string;
  completed_at: string | null;
}

const INBOX_COLUMNS = 'id, investigation_id, agent, kind, title, description, rationale, priority, status, subject_table, subject_id, payload, created_at, decided_at, auto_executed, undo_until, undone_at';

export async function loadInbox(orgId: string, status: 'proposed' | 'decided') {
  let q = supabase.from('ai_investigation_actions').select(INBOX_COLUMNS).eq('organization_id', orgId);
  // Superseded notices were replaced or no longer apply; nobody decided them.
  q = status === 'proposed' ? q.eq('status', 'proposed') : q.not('status', 'in', '(proposed,superseded)');
  const { data, error } = await q.order(status === 'proposed' ? 'created_at' : 'decided_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as InboxItem[];
}

export async function countInbox(orgId: string) {
  const { count } = await supabase
    .from('ai_investigation_actions')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .eq('status', 'proposed');
  return count ?? 0;
}

export async function loadRuns(orgId: string, limit = 20) {
  const { data, error } = await supabase
    .from('ai_investigations')
    .select('id, agent, trigger, status, steps, report, error, alert_id, created_at, completed_at')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as AgentRun[];
}

export interface AgentSettings {
  enabled: boolean;
  auto_investigate: boolean;
  agents: Record<string, boolean>;
  autonomy: Record<string, { mode?: string; set_by?: string | null; set_at?: string }>;
}

export async function loadAgentSettings(orgId: string): Promise<AgentSettings> {
  const { data } = await supabase.from('ai_settings').select('enabled, auto_investigate, agents, autonomy').eq('organization_id', orgId).maybeSingle();
  return {
    enabled: data?.enabled ?? true,
    auto_investigate: data?.auto_investigate ?? false,
    agents: { follow_through: true, ...((data?.agents as Record<string, boolean> | null) ?? {}) },
    autonomy: (data?.autonomy as AgentSettings['autonomy'] | null) ?? {},
  };
}

/** Switch one agent on or off (admins; enforced by row-level security). */
export async function setAgentEnabled(orgId: string, agent: AgentKey, on: boolean) {
  if (agent === 'investigator') {
    const { error } = await supabase.from('ai_settings').upsert({ organization_id: orgId, auto_investigate: on }, { onConflict: 'organization_id' });
    if (error) throw error;
    return;
  }
  // Merges one key server-side, so quick clicks on several switches can't
  // overwrite each other (each used to save the whole list from a stale copy).
  const { error } = await supabase.rpc('ss_set_agent_enabled', { p_org: orgId, p_agent: agent, p_on: on });
  if (error) throw error;
}

export interface PreviewFinding {
  kind: string;
  title: string;
  description: string;
  rationale: string;
  priority: string;
}

async function invokeRunAgents<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('run-agents', { body, headers: activeOrgHeaders() });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let message = 'Could not run the agent.';
    if (ctx && typeof ctx.json === 'function') {
      try { message = (await ctx.json())?.error ?? message; } catch { /* not JSON */ }
    }
    throw new Error(message);
  }
  return data as T;
}

/** What an agent would file right now, without filing anything (admins). */
export function previewAgent(agent: AgentKey) {
  return invokeRunAgents<{ findings: PreviewFinding[]; already_filed: number }>({ agent, preview: true });
}

/** Run one agent now (admins). Returns how many new inbox items it filed. */
export async function runAgentNow(agent: AgentKey) {
  const data = await invokeRunAgents<{ results?: Array<{ filed: number }> }>({ agent });
  return (data?.results ?? []).reduce((n, r) => n + (r.filed ?? 0), 0);
}

export interface TriageHint {
  itemId: string;
  label: string;
  kind: string;
}

/** Open triage proposals keyed by alert id, for badges on the Alerts page. */
export async function loadTriageHints(orgId: string) {
  const { data } = await supabase
    .from('ai_investigation_actions')
    .select('id, kind, dedupe_key, payload')
    .eq('organization_id', orgId)
    .eq('agent', 'triage')
    .eq('status', 'proposed')
    .limit(500);
  const hints = new Map<string, TriageHint>();
  for (const row of data ?? []) {
    const key = String(row.dedupe_key ?? '');
    const p = (row.payload ?? {}) as { alert_ids?: string[]; keep_alert_id?: string };
    const label = key.startsWith('triage-stale') ? 'Likely stale'
      : key.startsWith('triage-glitch') ? 'Likely bad data'
      : key.startsWith('triage-dup') ? 'Duplicate'
      : 'Related alerts';
    const ids = key.startsWith('triage-dup') ? [...(p.alert_ids ?? [])] : (p.alert_ids ?? []);
    for (const id of ids) if (!hints.has(id)) hints.set(id, { itemId: row.id, label, kind: row.kind });
    if (p.keep_alert_id && !hints.has(p.keep_alert_id)) hints.set(p.keep_alert_id, { itemId: row.id, label: 'Has duplicates', kind: row.kind });
  }
  return hints;
}

// ---------- delegated analyst briefs ----------
export type BriefCadence = 'once' | 'daily' | 'weekly' | 'monthly';

export interface AnalystBrief {
  id: string;
  question: string;
  cadence: BriefCadence;
  active: boolean;
  created_by: string;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: 'completed' | 'failed' | 'skipped' | null;
  last_error: string | null;
  runs: number;
  created_at: string;
}

export const CADENCE_LABEL: Record<BriefCadence, string> = { once: 'Once', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };

export async function loadBriefs(orgId: string) {
  const { data, error } = await supabase
    .from('analyst_briefs')
    .select('id, question, cadence, active, created_by, next_run_at, last_run_at, last_status, last_error, runs, created_at')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as AnalystBrief[];
}

/** Friendly message for database errors (the 10-brief cap, permissions). */
function briefError(error: { message?: string; code?: string }) {
  if (error.code === 'P0001' && error.message) return new Error(error.message);
  if (error.code === '42501') return new Error('You can only change briefs you wrote, unless you are an admin.');
  return new Error('Could not save the brief.');
}

export async function createBrief(orgId: string, userId: string, question: string, cadence: BriefCadence) {
  const { data, error } = await supabase
    .from('analyst_briefs')
    .insert({ organization_id: orgId, created_by: userId, question: question.trim(), cadence })
    .select('id')
    .single();
  if (error) throw briefError(error);
  return data.id as string;
}

export async function updateBrief(id: string, changes: Partial<Pick<AnalystBrief, 'active' | 'cadence' | 'question'>>) {
  const { data, error } = await supabase.from('analyst_briefs').update(changes).eq('id', id).select('id');
  if (error) throw briefError(error);
  if (!data?.length) throw new Error('You can only change briefs you wrote, unless you are an admin.');
}

export async function deleteBrief(id: string) {
  const { data, error } = await supabase.from('analyst_briefs').delete().eq('id', id).select('id');
  if (error) throw briefError(error);
  if (!data?.length) throw new Error('You can only delete briefs you wrote, unless you are an admin.');
}

/** Ask the analyst to answer a brief now. Uses one AI request; the report arrives in the inbox. */
export async function runBriefNow(briefId: string) {
  const { error } = await supabase.functions.invoke('ai-assist', { body: { action: 'run_brief', brief_id: briefId }, headers: activeOrgHeaders() });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let message = 'Could not start the analyst.';
    if (ctx && typeof ctx.json === 'function') {
      try { message = (await ctx.json())?.error ?? message; } catch { /* not JSON */ }
    }
    throw new Error(message);
  }
}

/** Fired when inbox items change, so the navigation count can refresh. */
export const AGENT_INBOX_CHANGED = 'sigmasense:agent-inbox-changed';


/** Actions an admin may let the agents carry out without approval (24-hour undo). */
export const AUTO_KINDS: Array<{ kind: string; label: string; detail: string }> = [
  { kind: 'dismiss_alerts', label: 'Dismiss stale, glitchy and duplicate alerts', detail: 'Alert triage closes alerts whose data stopped, that were a one-off data glitch, or that repeat an open alert. Each one can be put back exactly as it was for 24 hours.' },
  { kind: 'create_action_item', label: 'Create action items for problems on the way', detail: 'Early warning opens an action item when a metric is days from crossing its limit. Removed on undo if nobody has started it.' },
];

export async function setAutonomy(orgId: string, kind: string, on: boolean) {
  const { error } = await supabase.rpc('ss_set_autonomy', { p_org: orgId, p_kind: kind, p_on: on });
  if (error) throw error;
}

/** Undoes an action an agent carried out automatically (within 24 hours). */
export async function undoAgentAction(actionId: string) {
  const { error } = await supabase.functions.invoke('ai-assist', { body: { action: 'undo_action', action_id: actionId } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let message = 'Could not undo it.';
    if (ctx && typeof ctx.json === 'function') {
      try { message = (await ctx.json())?.error ?? message; } catch { /* not JSON */ }
    }
    throw new Error(message);
  }
}
