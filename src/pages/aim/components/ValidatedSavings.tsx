// Validated savings: each project's value model (what one unit of improvement
// in its metric is worth) checked against the data. Money counts only when
// the before/after test proves the metric improved, and uses the
// conservative end of the 95% interval.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../hooks/useToast';
import { lowerIsBetter } from '../../../../supabase/functions/run-agents/followThrough.ts';
import { readingWindow, valueSavings, type SavingsResult, type ValuePeriod } from '../../../../supabase/functions/_shared/savings.ts';
import { AIMEmptyState, AIMMetricTiles, AIMPanel } from './AIMSectionSystem';

interface Project { id: string; name: string; status: string | null; phase: string | null }
interface Metric { id: string; name: string; unit: string | null; target_value: number | null; baseline_value: number | null }
interface Model {
  id: string;
  project_id: string;
  metric_id: string;
  change_date: string;
  value_per_unit: number;
  value_period: ValuePeriod;
  one_time_cost: number;
  notes: string | null;
}
interface Row { model: Model; metric: Metric | null; result: SavingsResult | null; error?: string }

const MANAGERS = ['admin', 'org_leader', 'process_owner'];
const PERIOD_LABEL: Record<ValuePeriod, string> = { day: 'day', week: 'week', month: 'month', year: 'year' };
const money = (v: number) => `$${Math.round(v).toLocaleString()}`;
const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const unitOf = (m: Metric | null) => (!m?.unit ? '' : m.unit === '%' ? ' points' : m.unit === 'probability' ? '' : ` ${m.unit}`);

const STATUS: Record<SavingsResult['status'], { label: string; tone: string }> = {
  validated: { label: 'Validated', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  not_proven: { label: 'Not proven yet', tone: 'bg-gray-50 text-gray-700 ring-gray-200' },
  reversed: { label: 'Got worse', tone: 'bg-red-50 text-red-800 ring-red-200' },
  pending: { label: 'Waiting for data', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  unknown_direction: { label: 'Needs a direction', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
};

const EMPTY = { metric_id: '', change_date: '', value_per_unit: '', value_period: 'month' as ValuePeriod, one_time_cost: '', notes: '' };

export default function ValidatedSavings({ projects }: { projects: Project[] }) {
  const { organizationId, userRole } = useAuth();
  const { showToast } = useToast();
  const canManage = MANAGERS.includes(userRole ?? '');
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null); // project id
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    const [{ data: ms }, { data: models }] = await Promise.all([
      supabase.from('metrics').select('id, name, unit, target_value, baseline_value').eq('organization_id', organizationId).order('name'),
      supabase.from('savings_models').select('id, project_id, metric_id, change_date, value_per_unit, value_period, one_time_cost, notes').eq('organization_id', organizationId),
    ]);
    const metricList = (ms ?? []) as Metric[];
    setMetrics(metricList);
    const now = Date.now();
    const out: Row[] = [];
    for (const raw of (models ?? []) as Model[]) {
      const model = { ...raw, value_per_unit: Number(raw.value_per_unit), one_time_cost: Number(raw.one_time_cost) };
      const metric = metricList.find((m) => m.id === model.metric_id) ?? null;
      const w = readingWindow(model.change_date, now);
      const { data: rs, error } = await supabase.from('metric_data').select('value, timestamp')
        .eq('metric_id', model.metric_id)
        .gte('timestamp', new Date(w.from).toISOString()).lte('timestamp', new Date(w.to).toISOString())
        .order('timestamp', { ascending: true }).limit(10000);
      if (error || !metric) { out.push({ model, metric, result: null, error: 'Could not read the metric.' }); continue; }
      out.push({
        model, metric,
        result: valueSavings({
          readings: (rs ?? []) as Array<{ value: number; timestamp: string }>,
          changeDate: model.change_date, lowerIsBetter: lowerIsBetter(metric),
          valuePerUnit: model.value_per_unit, period: model.value_period, oneTimeCost: model.one_time_cost, nowMs: now,
        }),
      });
    }
    setRows(out);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { load(); }, [load]);

  const byProject = useMemo(() => new Map(rows.map((r) => [r.model.project_id, r])), [rows]);
  const totals = useMemo(() => {
    const validated = rows.filter((r) => r.result?.status === 'validated');
    return {
      annual: validated.reduce((s, r) => s + r.result!.annualValue, 0),
      toDate: validated.reduce((s, r) => s + r.result!.valueToDate, 0),
      validated: validated.length,
      unproven: rows.filter((r) => r.result && r.result.status !== 'validated').length,
      cost: rows.reduce((s, r) => s + r.model.one_time_cost, 0),
    };
  }, [rows]);

  const startEdit = (projectId: string) => {
    const r = byProject.get(projectId);
    setDraft(r ? {
      metric_id: r.model.metric_id, change_date: r.model.change_date, value_per_unit: String(r.model.value_per_unit),
      value_period: r.model.value_period, one_time_cost: r.model.one_time_cost ? String(r.model.one_time_cost) : '', notes: r.model.notes ?? '',
    } : EMPTY);
    setEditing(projectId);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationId || !editing) return;
    const value = Number(draft.value_per_unit.replace(/[$,\s]/g, ''));
    const cost = draft.one_time_cost.trim() ? Number(draft.one_time_cost.replace(/[$,\s]/g, '')) : 0;
    if (!draft.metric_id || !draft.change_date) { showToast('Choose the metric and the date the change went live.', 'warning'); return; }
    if (!(value > 0)) { showToast('Enter what one unit of improvement is worth, in dollars.', 'warning'); return; }
    if (!(cost >= 0)) { showToast('Enter the one-off cost in dollars, or leave it blank.', 'warning'); return; }
    setSaving(true);
    const row = {
      organization_id: organizationId, project_id: editing, metric_id: draft.metric_id, change_date: draft.change_date,
      value_per_unit: value, value_period: draft.value_period, one_time_cost: cost, notes: draft.notes.trim() || null,
    };
    const { error } = await supabase.from('savings_models').upsert(row, { onConflict: 'project_id' });
    setSaving(false);
    if (error) {
      showToast(error.code === '42501' ? 'Only process owners, leaders and admins can set a project’s value.' : 'Could not save. Try again.', 'error');
      return;
    }
    showToast('Value model saved. Checking it against the data…', 'success');
    setEditing(null);
    load();
  };

  const remove = async (projectId: string) => {
    const r = byProject.get(projectId);
    if (!r) return;
    const { error } = await supabase.from('savings_models').delete().eq('id', r.model.id);
    if (error) showToast('Could not remove it.', 'error');
    else { setEditing(null); load(); }
  };

  const selectedMetric = metrics.find((m) => m.id === draft.metric_id) ?? null;

  return (
    <div className="space-y-6">
      <AIMMetricTiles
        items={[
          { label: 'Validated savings', value: totals.validated ? money(totals.annual) : '—', detail: totals.validated ? `Per year, from ${totals.validated} proven project${totals.validated === 1 ? '' : 's'}` : 'None proven yet' },
          { label: 'Earned so far', value: totals.validated ? money(totals.toDate) : '—', detail: 'Validated savings since each change went live' },
          { label: 'Not proven yet', value: String(totals.unproven), detail: 'Projects whose data doesn’t show a real improvement yet' },
          { label: 'One-off costs', value: totals.cost ? money(totals.cost) : '—', detail: totals.cost && totals.annual ? `Validated return ${(totals.annual / totals.cost).toFixed(1)}× a year` : 'Recorded on value models' },
        ]}
      />

      <AIMPanel
        title="Validated savings"
        description="Say what one unit of improvement in a project’s metric is worth. SigmaSense compares the 90 days before the change with the time since (after a settling week) and counts savings only when the improvement is statistically real, using the cautious end of the range."
        icon="ri-shield-check-line"
        accentClass="from-emerald-600 to-ai-600"
      >
        {loading ? (
          <div className="py-8 text-center text-sm text-brand-500">Checking savings against the data…</div>
        ) : projects.length === 0 ? (
          <AIMEmptyState icon="ri-briefcase-4-line" title="No improvement projects yet" description="Start a DMAIC project, then give it a value model here." />
        ) : (
          <ul className="divide-y divide-brand-100">
            {projects.map((p) => {
              const r = byProject.get(p.id);
              const res = r?.result ?? null;
              const st = res ? STATUS[res.status] : null;
              const u = unitOf(r?.metric ?? null);
              return (
                <li key={p.id} className="py-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-brand-900">{p.name}</span>
                        {st && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${st.tone}`}>{st.label}</span>}
                      </div>
                      {r ? (
                        <p className="mt-1 text-sm text-brand-700">
                          {r.metric?.name ?? 'Metric removed'} · each unit of improvement worth {money(r.model.value_per_unit)} a {PERIOD_LABEL[r.model.value_period]} · live since {new Date(`${r.model.change_date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-brand-500">No value model yet.</p>
                      )}
                      {res && (
                        <p className="mt-1 text-sm text-brand-600">
                          {res.status === 'pending' && `Needs at least 7 days of data on each side; there are ${res.beforeDays} before and ${res.afterDays} after the settling week.`}
                          {res.status === 'unknown_direction' && 'SigmaSense can’t tell whether higher or lower is better for this metric. Set its baseline and target.'}
                          {res.test.before !== undefined && res.status !== 'pending' && res.status !== 'unknown_direction' && (
                            <>Averaged {fmt(res.test.before)} before and {fmt(res.test.after!)} after. The difference is {res.test.evidence}.</>
                          )}
                          {res.status === 'not_proven' && res.potentialAnnualValue != null && ` If it holds and becomes clear in the data, it would be worth about ${money(res.potentialAnnualValue)} a year.`}
                        </p>
                      )}
                      {r?.error && <p className="mt-1 text-sm text-red-700">{r.error}</p>}
                    </div>
                    <div className="shrink-0 text-left md:text-right">
                      {res?.status === 'validated' && (
                        <>
                          <div className="text-lg font-semibold text-emerald-800">{money(res.annualValue)} <span className="text-sm font-normal text-brand-500">/ year</span></div>
                          <div className="text-xs text-brand-600">
                            {fmt(res.conservativeImprovement!)}{u} better (cautious) · {money(res.valueToDate)} earned
                          </div>
                          {res.roi !== null && (
                            <div className="text-xs text-brand-600">ROI {Math.round(res.roi * 100)}% a year · pays back in {res.paybackMonths! < 1 ? 'under a month' : `${res.paybackMonths!.toFixed(1)} months`}</div>
                          )}
                        </>
                      )}
                      {canManage && editing !== p.id && (
                        <button type="button" onClick={() => startEdit(p.id)} className="mt-1 text-sm font-semibold text-ai-700 hover:underline">
                          {r ? 'Edit value' : 'Set value'}
                        </button>
                      )}
                    </div>
                  </div>

                  {editing === p.id && (
                    <form onSubmit={save} className="mt-3 grid gap-3 rounded-xl border border-brand-100 bg-brand-50/40 p-4 sm:grid-cols-2">
                      <label className="text-xs font-medium text-brand-700">
                        Metric the project moves
                        <select value={draft.metric_id} onChange={(e) => setDraft({ ...draft, metric_id: e.target.value })}
                          className="mt-1 block min-h-[40px] w-full rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900">
                          <option value="">Choose…</option>
                          {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-medium text-brand-700">
                        Change went live
                        <input type="date" value={draft.change_date} onChange={(e) => setDraft({ ...draft, change_date: e.target.value })}
                          className="mt-1 block min-h-[40px] w-full rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900" />
                      </label>
                      <div className="text-xs font-medium text-brand-700 sm:col-span-2">
                        Each one-unit improvement{selectedMetric ? ` in ${selectedMetric.name}${unitOf(selectedMetric) ? ` (1${unitOf(selectedMetric)})` : ''}` : ''} is worth
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="text-sm text-brand-500">$</span>
                          <input inputMode="decimal" value={draft.value_per_unit} onChange={(e) => setDraft({ ...draft, value_per_unit: e.target.value })}
                            aria-label="Value of one unit of improvement" placeholder="2000"
                            className="w-32 min-h-[40px] rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900" />
                          <span className="text-sm text-brand-600">per</span>
                          <select value={draft.value_period} onChange={(e) => setDraft({ ...draft, value_period: e.target.value as ValuePeriod })}
                            aria-label="Per period" className="min-h-[40px] rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900">
                            {(Object.keys(PERIOD_LABEL) as ValuePeriod[]).map((k) => <option key={k} value={k}>{PERIOD_LABEL[k]}</option>)}
                          </select>
                        </div>
                        <span className="mt-1 block font-normal text-brand-500">For example, each point off the no-show rate fills about 20 more slots a month at $100 each: $2,000 per month.</span>
                      </div>
                      <label className="text-xs font-medium text-brand-700">
                        One-off cost (optional)
                        <input inputMode="decimal" value={draft.one_time_cost} onChange={(e) => setDraft({ ...draft, one_time_cost: e.target.value })} placeholder="0"
                          className="mt-1 block min-h-[40px] w-full rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900" />
                      </label>
                      <label className="text-xs font-medium text-brand-700">
                        How the value was worked out (optional)
                        <input value={draft.notes} maxLength={1000} onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                          className="mt-1 block min-h-[40px] w-full rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900" />
                      </label>
                      <div className="flex flex-wrap gap-2 sm:col-span-2">
                        <button type="submit" disabled={saving} className="min-h-[40px] rounded-lg bg-ai-600 px-4 text-sm font-semibold text-white hover:bg-ai-700 disabled:opacity-50">
                          {saving ? 'Saving…' : 'Save and check'}
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="min-h-[40px] rounded-lg border border-brand-200 px-4 text-sm text-brand-700 hover:bg-white">Cancel</button>
                        {byProject.get(p.id) && (
                          <button type="button" onClick={() => remove(p.id)} className="min-h-[40px] rounded-lg px-4 text-sm text-red-700 hover:bg-red-50">Remove value model</button>
                        )}
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AIMPanel>
    </div>
  );
}
