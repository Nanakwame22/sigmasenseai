// Root-cause assistant: pick a metric, see which other metrics move with it
// (and which move first), then confirm or reject each candidate. Confirmed
// drivers become a fishbone draft with the evidence attached.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { findDrivers, fishboneFromDrivers, type Driver, type DriverResult, type SeriesInput } from '../../../../supabase/functions/_shared/drivers.ts';

interface MetricRow { id: string; name: string; unit: string | null }

const LOOKBACK_DAYS = 180;
/** Readings about a week apart: look back three years instead. */
const WEEKLY_GAP_DAYS = 3.5;
const WEEKLY_LOOKBACK_DAYS = 3 * 365;
const MAX_ROWS = 5000;

export default function DriverFinder({ organizationId, userId, onCreated }: { organizationId: string; userId: string; onCreated: () => void }) {
  const { showToast } = useToast();
  const [metrics, setMetrics] = useState<MetricRow[]>([]);
  const [targetId, setTargetId] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DriverResult | null>(null);
  const [decision, setDecision] = useState<Record<string, 'confirmed' | 'rejected'>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('metrics').select('id, name, unit').eq('organization_id', organizationId).order('name')
      .then(({ data }) => setMetrics((data ?? []) as MetricRow[]));
  }, [organizationId]);

  const target = useMemo(() => metrics.find((m) => m.id === targetId) ?? null, [metrics, targetId]);

  const run = async () => {
    if (!target) return;
    setRunning(true); setResult(null); setDecision({});
    try {
      // Read every metric's recent readings, anchored to the target's latest reading.
      const { data: lastRows } = await supabase.from('metric_data').select('timestamp').eq('metric_id', target.id)
        .order('timestamp', { ascending: false }).limit(3);
      const last = lastRows?.[0];
      if (!last) { setResult({ grain: null, drivers: [], tested: 0, reason: `${target.name} has no readings yet.` }); return; }
      const to = Date.parse(last.timestamp);
      // Weekly feeds need a longer history to have enough periods to compare.
      const oldest = Date.parse(lastRows![lastRows!.length - 1].timestamp);
      const weekly = lastRows!.length === 3 && (to - oldest) / 2 >= WEEKLY_GAP_DAYS * 86_400_000;
      const from = new Date(to - (weekly ? WEEKLY_LOOKBACK_DAYS : LOOKBACK_DAYS) * 86_400_000).toISOString();
      const series: SeriesInput[] = [];
      for (const m of metrics) {
        const { data } = await supabase.from('metric_data').select('value, timestamp').eq('metric_id', m.id)
          .gte('timestamp', from).lte('timestamp', last.timestamp).order('timestamp', { ascending: true }).limit(MAX_ROWS);
        if (data && data.length >= 10) series.push({ id: m.id, name: m.name, unit: m.unit, readings: data as SeriesInput['readings'] });
      }
      const t = series.find((s) => s.id === target.id);
      setResult(t ? findDrivers(t, series) : { grain: null, drivers: [], tested: 0, reason: `${target.name} needs at least 10 readings.` });
    } catch {
      showToast('Could not analyse the data. Try again.', 'error');
    } finally {
      setRunning(false);
    }
  };

  const confirmed = (result?.drivers ?? []).filter((d) => decision[d.id] === 'confirmed');

  const createFishbone = async () => {
    if (!target || !confirmed.length) return;
    setSaving(true);
    const { error } = await supabase.from('root_cause_analyses').insert({
      organization_id: organizationId,
      metric_id: target.id,
      title: `Why does ${target.name} change?`,
      problem_statement: `Drivers of ${target.name} found in the data and confirmed by the team.`,
      analysis_type: 'fishbone',
      categories: fishboneFromDrivers(confirmed),
      causes: null,
      root_causes: confirmed.map((d) => ({ title: d.name, metric_id: d.id, evidence: d.evidence, confirmed: true })),
      action_items: [],
      status: 'in_progress',
      priority: 'medium',
      created_by: userId,
      tags: ['driver-analysis'],
      results: {
        source: 'driver-analysis', grain: result?.grain, tested: result?.tested,
        drivers: result?.drivers.map((d) => ({ id: d.id, name: d.name, lag: d.lag, r: d.r, p: d.p, q: d.q, n: d.n, decision: decision[d.id] ?? 'undecided' })),
      },
    });
    setSaving(false);
    if (error) { showToast('Could not create the analysis.', 'error'); return; }
    showToast('Fishbone created from the confirmed drivers.', 'success');
    setResult(null); setDecision({});
    onCreated();
  };

  const decide = (d: Driver, v: 'confirmed' | 'rejected') =>
    setDecision((prev) => ({ ...prev, [d.id]: prev[d.id] === v ? undefined! : v }));

  return (
    <section aria-labelledby="driver-finder-heading" className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-100">
          <i aria-hidden="true" className="ri-node-tree text-lg" />
        </div>
        <div className="min-w-0">
          <h2 id="driver-finder-heading" className="text-base font-semibold text-gray-900">Find likely drivers</h2>
          <p className="mt-1 text-sm text-gray-600">
            Pick a metric. SigmaSense checks every other metric for changes that move with it, or move first, after removing shared trends and daily rhythms.
            These are candidate causes: confirm the ones your team recognises and turn them into a fishbone.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-xs font-medium text-gray-700">
          Metric to explain
          <select value={targetId} onChange={(e) => { setTargetId(e.target.value); setResult(null); }}
            className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
            <option value="">Choose a metric…</option>
            {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={run} disabled={!target || running}
          className="min-h-[40px] rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50">
          {running ? 'Analysing…' : 'Find drivers'}
        </button>
      </div>

      {result && (
        <div className="mt-4" role="status">
          {result.reason ? (
            <p className="text-sm text-amber-800">{result.reason}</p>
          ) : result.drivers.length === 0 ? (
            <p className="text-sm text-gray-700">
              No other metric moves with {target?.name} beyond what chance would explain ({result.tested} tested, by {result.grain}).
              Its changes may come from something you don’t measure yet.
            </p>
          ) : (
            <>
              <p className="text-sm text-gray-700">{result.drivers.length} of {result.tested} metrics move with {target?.name} (by {result.grain}):</p>
              <ul className="mt-2 divide-y divide-gray-100">
                {result.drivers.map((d) => (
                  <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-gray-900">{d.name}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{d.category}</span>
                        {d.lag > 0 && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">leads by {d.lag} {d.grain}{d.lag === 1 ? '' : 's'}</span>}
                      </div>
                      <p className="mt-1 text-sm text-gray-600">{d.evidence}</p>
                    </div>
                    <div className="flex shrink-0 gap-2" role="group" aria-label={`Decide on ${d.name}`}>
                      <button type="button" onClick={() => decide(d, 'confirmed')} aria-pressed={decision[d.id] === 'confirmed'}
                        className={`min-h-[32px] rounded-lg border px-3 text-xs font-medium ${decision[d.id] === 'confirmed' ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                        Confirm
                      </button>
                      <button type="button" onClick={() => decide(d, 'rejected')} aria-pressed={decision[d.id] === 'rejected'}
                        className={`min-h-[32px] rounded-lg border px-3 text-xs font-medium ${decision[d.id] === 'rejected' ? 'border-red-600 bg-red-50 text-red-800' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                        Reject
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" onClick={createFishbone} disabled={!confirmed.length || saving}
                  className="min-h-[40px] rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50">
                  {saving ? 'Creating…' : `Create fishbone from ${confirmed.length || 'confirmed'} driver${confirmed.length === 1 ? '' : 's'}`}
                </button>
                <span className="text-xs text-gray-500">Correlation isn’t proof of cause; confirm only what your team can explain.</span>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
