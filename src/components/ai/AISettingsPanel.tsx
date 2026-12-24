// Organization settings → AI assistant. Everyone sees today's allowance and
// the last 30 days of AI use; admins (integration managers) can turn AI off
// and lower the daily limit (raising it above 50 needs SigmaSense, enforced
// in the database).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { addToast } from '../../hooks/useToast';
import { aiQuota, type AiQuota } from '../../services/aiAssist';

const STANDARD_LIMIT = 50;
const FEATURE_LABEL: Record<string, string> = {
  explain_alert: 'Alert explanations',
  ask: 'Questions (Ask AIM / Ask Sigma)',
  explain_regression: 'Analysis explanations',
  investigate: 'Alert investigations (agent)',
};

interface UsageRow { feature: string; status: string; created_at: string }

export default function AISettingsPanel() {
  const { organizationId } = useAuth();
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [autoInvestigate, setAutoInvestigate] = useState(false);
  const [limit, setLimit] = useState(STANDARD_LIMIT);
  const [savedLimit, setSavedLimit] = useState(STANDARD_LIMIT);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [settingsRes, manageRes, usageRes, quotaRes] = await Promise.all([
      supabase.from('ai_settings').select('enabled, daily_limit, auto_investigate').eq('organization_id', organizationId).maybeSingle(),
      supabase.rpc('ss_can_manage_integrations', { target_org: organizationId }),
      supabase.from('ai_usage').select('feature, status, created_at').eq('organization_id', organizationId).gte('created_at', since).order('created_at', { ascending: false }).limit(2000),
      aiQuota().catch(() => null),
    ]);
    setEnabled(settingsRes.data?.enabled ?? true);
    setAutoInvestigate(settingsRes.data?.auto_investigate ?? false);
    setLimit(settingsRes.data?.daily_limit ?? STANDARD_LIMIT);
    setSavedLimit(settingsRes.data?.daily_limit ?? STANDARD_LIMIT);
    setCanManage(manageRes.data === true);
    setUsage((usageRes.data ?? []) as UsageRow[]);
    setQuota(quotaRes?.quota ?? null);
    setConfigured(quotaRes ? quotaRes.configured : null);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { load(); }, [load]);

  const summary = useMemo(() => {
    const ok = usage.filter((u) => u.status === 'ok');
    const byFeature = new Map<string, number>();
    ok.forEach((u) => byFeature.set(u.feature, (byFeature.get(u.feature) ?? 0) + 1));
    const days = new Map<string, number>();
    ok.forEach((u) => {
      const d = u.created_at.slice(0, 10);
      days.set(d, (days.get(d) ?? 0) + 1);
    });
    return {
      total: ok.length,
      errors: usage.filter((u) => u.status === 'error').length,
      limited: usage.filter((u) => u.status === 'limited').length,
      byFeature: [...byFeature.entries()].sort((a, b) => b[1] - a[1]),
      busiestDay: Math.max(0, ...days.values()),
      activeDays: days.size,
    };
  }, [usage]);

  const save = async (next: { enabled?: boolean; daily_limit?: number; auto_investigate?: boolean }) => {
    if (!organizationId) return;
    setSaving(true);
    const row = {
      organization_id: organizationId,
      enabled: next.enabled ?? enabled,
      daily_limit: next.daily_limit ?? limit,
      auto_investigate: next.auto_investigate ?? autoInvestigate,
    };
    const { error } = await supabase.from('ai_settings').upsert(row, { onConflict: 'organization_id' });
    setSaving(false);
    if (error) {
      addToast(error.message.includes('at most') ? error.message : 'Could not save AI settings.', 'error');
      await load();
      return;
    }
    setEnabled(row.enabled);
    setAutoInvestigate(row.auto_investigate);
    setSavedLimit(row.daily_limit);
    addToast('AI settings saved', 'success');
    const q = await aiQuota().catch(() => null);
    if (q) setQuota(q.quota);
  };

  const maxLimit = Math.max(STANDARD_LIMIT, savedLimit);

  if (loading) {
    return <div className="h-48 animate-pulse rounded-xl bg-gray-100" aria-label="Loading AI settings" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-900">AI assistant</h3>
        <p className="mt-1 text-sm text-gray-600">
          Explains alerts and analyses, investigates alerts and proposes actions for you to approve, and answers questions about your organization's data. It sends metric names, numbers, dates and
          titles to OpenAI, never patient records. Answers are marked AI-generated.
        </p>
      </div>

      {configured === false && (
        <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          AI is not switched on for SigmaSense yet, so it is unavailable for every organization.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500">Left today</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">
            {quota ? (quota.enabled ? quota.remaining : 0) : '—'}
            <span className="text-sm font-normal text-gray-500"> / {savedLimit}</span>
          </p>
          <p className="mt-1 text-xs text-gray-500">Resets at midnight UTC</p>
        </div>
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500">Requests, last 30 days</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">{summary.total}</p>
          <p className="mt-1 text-xs text-gray-500">On {summary.activeDays} day{summary.activeDays === 1 ? '' : 's'} · busiest day {summary.busiestDay}</p>
        </div>
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-xs font-medium text-gray-500">Did not complete</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">{summary.errors + summary.limited}</p>
          <p className="mt-1 text-xs text-gray-500">{summary.errors} errors · {summary.limited} over the daily limit</p>
        </div>
      </div>

      {summary.byFeature.length > 0 && (
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-sm font-medium text-gray-900">What it was used for</p>
          <ul className="mt-2 space-y-1.5">
            {summary.byFeature.map(([feature, count]) => (
              <li key={feature} className="flex items-center justify-between text-sm">
                <span className="text-gray-700">{FEATURE_LABEL[feature] ?? feature}</span>
                <span className="tabular-nums text-gray-900">{count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-xl border border-gray-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-gray-900">Allow AI in this organization</p>
            <p className="text-xs text-gray-500">When off, Explain with AI and AI answers are unavailable; Ask AIM falls back to direct lookups.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Allow AI in this organization"
            disabled={!canManage || saving}
            onClick={() => save({ enabled: !enabled })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${enabled ? 'bg-cyan-600' : 'bg-gray-300'}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
          <div>
            <p className="text-sm font-medium text-gray-900">Investigate new high and critical alerts automatically</p>
            <p className="text-xs text-gray-500">
              The agent writes a root-cause report and proposes actions within about 10 minutes of the alert. It only proposes; someone still
              approves each action. Each investigation counts as one request.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoInvestigate}
            aria-label="Investigate new high and critical alerts automatically"
            disabled={!canManage || saving || !enabled}
            onClick={() => save({ auto_investigate: !autoInvestigate })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${autoInvestigate && enabled ? 'bg-cyan-600' : 'bg-gray-300'}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${autoInvestigate && enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-gray-100 pt-4">
          <label className="text-sm">
            <span className="block font-medium text-gray-900">Daily request limit</span>
            <span className="block text-xs text-gray-500">Up to {maxLimit}. Contact SigmaSense for more.</span>
            <input
              type="number"
              min={0}
              max={maxLimit}
              value={limit}
              disabled={!canManage || saving}
              onChange={(e) => setLimit(Math.max(0, Math.min(maxLimit, Math.round(Number(e.target.value) || 0))))}
              className="mt-1.5 w-28 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-50"
            />
          </label>
          <button
            type="button"
            disabled={!canManage || saving || limit === savedLimit}
            onClick={() => save({ daily_limit: limit })}
            className="min-h-[40px] rounded-lg bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save limit'}
          </button>
        </div>
        {!canManage && <p className="mt-3 text-xs text-gray-500">Only admins and managers can change these settings.</p>}
      </div>
    </div>
  );
}
