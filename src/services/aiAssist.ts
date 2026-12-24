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
