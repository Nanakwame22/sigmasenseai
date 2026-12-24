// Client for the ai-assist edge function (built-in AI, run on SigmaSense's
// server). The browser never holds an AI provider key.
import { supabase } from '../lib/supabase';
import { activeOrgHeaders } from '../lib/activeOrganization';

export interface AlertExplanation {
  headline: string;
  what_happened: string;
  likely_causes: Array<{ cause: string; evidence: string; confidence: 'low' | 'medium' | 'high' }>;
  what_to_check: string[];
  data_note: string;
  overall_confidence: 'low' | 'medium' | 'high';
}

export interface AiQuota {
  enabled: boolean;
  daily_limit: number;
  used_today: number;
  remaining: number;
}

export class AiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ai-assist', { body, headers: activeOrgHeaders() });
  if (error) {
    // FunctionsHttpError carries the response; read our { error, code } body.
    const ctx = (error as { context?: Response }).context;
    let message = 'The AI assistant is unavailable right now.';
    let code: string | undefined;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        message = payload?.error ?? message;
        code = payload?.code;
      } catch {
        /* not JSON */
      }
    }
    throw new AiError(message, code);
  }
  return data as T;
}

export function explainAlert(alertId: string, refresh = false) {
  return call<{ explanation: AlertExplanation; explained_at?: string; cached?: boolean; model?: string }>({
    action: 'explain_alert',
    alert_id: alertId,
    refresh,
  });
}

export function askAI(question: string, history: Array<{ role: 'user' | 'assistant'; content: string }> = []) {
  return call<{ answer: string; data_used: Array<{ tool: string; args: Record<string, unknown> }>; model?: string }>({
    action: 'ask',
    question,
    history,
  });
}

export function aiQuota() {
  return call<{ quota: AiQuota; model: string; configured: boolean }>({ action: 'quota' });
}

export interface RegressionExplanation {
  headline: string;
  summary: string;
  drivers: Array<{ name: string; effect: string; strength: 'strong' | 'moderate' | 'weak' | 'not significant'; evidence: string }>;
  cautions: string[];
  next_steps: string[];
  overall_confidence: 'low' | 'medium' | 'high';
}

export interface RegressionSummaryInput {
  outcome: string;
  n: number;
  r_squared: number;
  adjusted_r_squared: number;
  f_p_value: number;
  residual_standard_error: number;
  durbin_watson: number;
  drivers: Array<{ name: string; coefficient: number; standardized_beta: number | null; p_value: number; ci95: [number, number]; vif: number | null }>;
  flat_drivers: string[];
}

export function explainRegression(analysis: RegressionSummaryInput) {
  return call<{ explanation: RegressionExplanation; model?: string }>({ action: 'explain_regression', analysis });
}

// ---------- investigation agent ----------
export type ProposedActionKind = 'create_action_item' | 'start_root_cause' | 'acknowledge_alert';
export type Confidence = 'low' | 'medium' | 'high';

export interface InvestigationReport {
  headline: string;
  summary: string;
  findings: Array<{ finding: string; evidence: string }>;
  hypotheses: Array<{ cause: string; category: string; evidence_for: string; evidence_against: string; confidence: Confidence }>;
  conclusion: string;
  data_gaps: string[];
  proposed_actions: unknown[];
  overall_confidence: Confidence;
}

export interface Investigation {
  id: string;
  alert_id: string | null;
  trigger: 'manual' | 'auto';
  status: 'running' | 'completed' | 'failed';
  steps: Array<{ tool: string; summary: string; at: string }>;
  report: InvestigationReport | null;
  error: string | null;
  cost_usd: number;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface InvestigationAction {
  id: string;
  investigation_id: string;
  kind: ProposedActionKind;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  rationale: string;
  due_in_days: number | null;
  status: 'proposed' | 'approved' | 'dismissed' | 'failed';
  result_table: string | null;
  result_id: string | null;
  decided_by: string | null;
  decided_at: string | null;
}

/** Starts the agent; it runs on the server and records its steps as it goes. */
export function investigateAlert(alertId: string) {
  return call<{ investigation_id: string; already_running?: boolean }>({ action: 'investigate', alert_id: alertId });
}

/** Approve (carried out with your own permissions) or dismiss one proposal. */
export function decideInvestigationAction(
  actionId: string,
  decision: 'approve' | 'dismiss',
  edits?: { title?: string; description?: string; priority?: string },
) {
  return call<{ status: string; result_table?: string; result_id?: string; error?: string }>({
    action: 'decide_action',
    action_id: actionId,
    decision,
    edits,
  });
}

export async function latestInvestigation(alertId: string) {
  const { data } = await supabase
    .from('ai_investigations')
    .select('id, alert_id, trigger, status, steps, report, error, cost_usd, created_by, created_at, completed_at')
    .eq('alert_id', alertId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return { investigation: null, actions: [] as InvestigationAction[] };
  const { data: actions } = await supabase
    .from('ai_investigation_actions')
    .select('id, investigation_id, kind, title, description, priority, rationale, due_in_days, status, result_table, result_id, decided_by, decided_at')
    .eq('investigation_id', data.id)
    .order('created_at', { ascending: true });
  return { investigation: data as Investigation, actions: (actions ?? []) as InvestigationAction[] };
}
