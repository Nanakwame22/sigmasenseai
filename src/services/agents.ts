// SigmaSense agents: the shared inbox (proposals and notices from every
// agent), the run log, per-agent switches and "Run now".
//
// Agents only file items. Approving one goes through ai-assist's
// decide_action, which carries it out with the member's own permissions.
import { supabase } from '../lib/supabase';
import { activeOrgHeaders } from '../lib/activeOrganization';

export type AgentKey = 'investigator' | 'follow_through' | 'triage' | 'data_steward' | 'project_copilot' | 'early_warning' | 'analyst';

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
  status: 'proposed' | 'approved' | 'dismissed' | 'failed';
  subject_table: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  decided_at: string | null;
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

const INBOX_COLUMNS = 'id, investigation_id, agent, kind, title, description, rationale, priority, status, subject_table, subject_id, payload, created_at, decided_at';

export async function loadInbox(orgId: string, status: 'proposed' | 'decided') {
  let q = supabase.from('ai_investigation_actions').select(INBOX_COLUMNS).eq('organization_id', orgId);
  q = status === 'proposed' ? q.eq('status', 'proposed') : q.neq('status', 'proposed');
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
}

export async function loadAgentSettings(orgId: string): Promise<AgentSettings> {
  const { data } = await supabase.from('ai_settings').select('enabled, auto_investigate, agents').eq('organization_id', orgId).maybeSingle();
  return {
    enabled: data?.enabled ?? true,
    auto_investigate: data?.auto_investigate ?? false,
    agents: { follow_through: true, ...((data?.agents as Record<string, boolean> | null) ?? {}) },
  };
}

/** Switch one agent on or off (admins; enforced by row-level security). */
export async function setAgentEnabled(orgId: string, current: AgentSettings, agent: AgentKey, on: boolean) {
  const row = agent === 'investigator'
    ? { organization_id: orgId, auto_investigate: on }
    : { organization_id: orgId, agents: { ...current.agents, [agent]: on } };
  const { error } = await supabase.from('ai_settings').upsert(row, { onConflict: 'organization_id' });
  if (error) throw error;
}

/** Run one agent now (admins). Returns how many new inbox items it filed. */
export async function runAgentNow(agent: AgentKey) {
  const { data, error } = await supabase.functions.invoke('run-agents', { body: { agent }, headers: activeOrgHeaders() });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let message = 'Could not run the agent.';
    if (ctx && typeof ctx.json === 'function') {
      try { message = (await ctx.json())?.error ?? message; } catch { /* not JSON */ }
    }
    throw new Error(message);
  }
  const results = (data?.results ?? []) as Array<{ filed: number; status: string }>;
  return results.reduce((n, r) => n + (r.filed ?? 0), 0);
}
