// "Did the change work?": compares a metric before and after a date with the
// same significance test the follow-through agent uses (Welch's t-test, or
// Mann-Whitney for skewed data), and says plainly whether it improved.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { beforeAfter, type BeforeAfterResult } from '../../../services/statisticalTests';
import { lowerIsBetter } from '../../../../supabase/functions/run-agents/followThrough.ts';

interface MetricOption {
  id: string;
  name: string;
  unit: string | null;
  target_value: number | null;
  baseline_value: number | null;
}

const DAY = 86_400_000;
const WINDOWS = [14, 28, 56, 90];
const MAX_READINGS = 5000;

const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

/** Daily means when there are several readings a day, so busy hours don't outvote quiet ones. */
function daily(readings: Array<{ value: number; timestamp: string }>): number[] {
  const by = new Map<string, { s: number; n: number }>();
  for (const r of readings) {
    const v = Number(r.value);
    if (!Number.isFinite(v)) continue;
    const k = r.timestamp.slice(0, 10);
    const e = by.get(k) ?? { s: 0, n: 0 };
    e.s += v; e.n++;
    by.set(k, e);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, e]) => e.s / e.n);
}

export default function BeforeAfterPanel({ organizationId }: { organizationId: string }) {
  const [metrics, setMetrics] = useState<MetricOption[]>([]);
  const [metricId, setMetricId] = useState('');
  const [changeDate, setChangeDate] = useState('');
  const [windowDays, setWindowDays] = useState(28);
  const [byDay, setByDay] = useState(true);
  const [result, setResult] = useState<BeforeAfterResult | null>(null);
  const [range, setRange] = useState<{ first: string; last: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    supabase.from('metrics').select('id, name, unit, target_value, baseline_value')
      .eq('organization_id', organizationId).order('name')
      .then(({ data }) => setMetrics((data ?? []) as MetricOption[]));
  }, [organizationId]);

  const metric = useMemo(() => metrics.find((m) => m.id === metricId) ?? null, [metrics, metricId]);

  // Show the metric's data range so people pick a date that has data around it.
  useEffect(() => {
    setRange(null); setResult(null); setError(null);
    if (!metricId) return;
    Promise.all([
      supabase.from('metric_data').select('timestamp').eq('metric_id', metricId).order('timestamp', { ascending: true }).limit(1),
      supabase.from('metric_data').select('timestamp').eq('metric_id', metricId).order('timestamp', { ascending: false }).limit(1),
    ]).then(([a, b]) => {
      const first = a.data?.[0]?.timestamp, last = b.data?.[0]?.timestamp;
      if (first && last) setRange({ first: first.slice(0, 10), last: last.slice(0, 10) });
    });
  }, [metricId]);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metric || !changeDate) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const at = Date.parse(`${changeDate}T00:00:00Z`);
      const { data, error: err } = await supabase.from('metric_data').select('value, timestamp')
        .eq('metric_id', metric.id)
        .gte('timestamp', new Date(at - windowDays * DAY).toISOString())
        .lt('timestamp', new Date(at + windowDays * DAY).toISOString())
        .order('timestamp', { ascending: true })
        .limit(MAX_READINGS);
      if (err) throw err;
      const rows = (data ?? []) as Array<{ value: number; timestamp: string }>;
      const split = (side: 'before' | 'after') => rows.filter((r) => (Date.parse(r.timestamp) < at) === (side === 'before'));
      const pick = (rs: typeof rows) => (byDay ? daily(rs) : rs.map((r) => Number(r.value)).filter(Number.isFinite));
      setResult(beforeAfter(pick(split('before')), pick(split('after')), { lowerIsBetter: lowerIsBetter(metric), minN: 5 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not compare the data.');
    } finally {
      setBusy(false);
    }
  };

  const unit = metric?.unit ? (metric.unit === '%' ? '%' : ` ${metric.unit}`) : '';
  const verdict = result && {
    improved: { label: 'It worked', tone: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: 'ri-checkbox-circle-line' },
    worse: { label: 'It got worse', tone: 'border-red-200 bg-red-50 text-red-900', icon: 'ri-error-warning-line' },
    no_change: { label: 'No real change', tone: 'border-gray-200 bg-gray-50 text-gray-900', icon: 'ri-subtract-line' },
    unknown_direction: { label: 'It changed', tone: 'border-amber-200 bg-amber-50 text-amber-900', icon: 'ri-question-line' },
    not_enough_data: { label: 'Not enough data', tone: 'border-amber-200 bg-amber-50 text-amber-900', icon: 'ri-information-line' },
  }[result.verdict];

  return (
    <section aria-labelledby="before-after-heading" className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
      <h2 id="before-after-heading" className="text-lg font-semibold text-gray-900">Did the change work?</h2>
      <p className="mt-1 text-sm text-gray-600">
        Pick a metric and the date a change went live. SigmaSense compares the periods before and after with a significance test, so normal ups and downs aren’t mistaken for a result.
      </p>

      <form onSubmit={run} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <div>
          <label htmlFor="ba-metric" className="block text-xs font-medium text-gray-700">Metric</label>
          <select id="ba-metric" value={metricId} onChange={(e) => setMetricId(e.target.value)}
            className="mt-1 min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
            <option value="">Choose a metric…</option>
            {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ba-date" className="block text-xs font-medium text-gray-700">Change went live</label>
          <input id="ba-date" type="date" value={changeDate} onChange={(e) => setChangeDate(e.target.value)}
            min={range?.first} max={range?.last}
            className="mt-1 min-h-[40px] rounded-lg border border-gray-300 px-3 text-sm text-gray-900" />
        </div>
        <div>
          <label htmlFor="ba-window" className="block text-xs font-medium text-gray-700">Compare</label>
          <select id="ba-window" value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}
            className="mt-1 min-h-[40px] rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
            {WINDOWS.map((w) => <option key={w} value={w}>{w} days each side</option>)}
          </select>
        </div>
        <button type="submit" disabled={!metric || !changeDate || busy}
          className="min-h-[40px] rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Comparing…' : 'Compare'}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        {range && <span>Data from {range.first} to {range.last}.</span>}
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={byDay} onChange={(e) => setByDay(e.target.checked)} className="rounded border-gray-300" />
          Compare daily averages (recommended for hourly data)
        </label>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}

      {result && verdict && (
        <div role="status" className={`mt-4 rounded-lg border p-4 ${verdict.tone}`}>
          <p className="flex items-center gap-2 text-base font-semibold">
            <i aria-hidden="true" className={verdict.icon} />{verdict.label}
          </p>
          {result.verdict === 'not_enough_data' ? (
            <p className="mt-1 text-sm">
              There are {result.n1} {byDay ? 'days' : 'readings'} before and {result.n2} after that date in this window; at least 5 of each are needed. Try a longer window or a date with data on both sides.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm">
                {metric?.name} averaged <strong>{fmt(result.before!)}{unit}</strong> before and <strong>{fmt(result.after!)}{unit}</strong> after
                {result.changePct != null ? ` (${result.changePct > 0 ? '+' : ''}${result.changePct.toFixed(1)}%)` : ''}.
                {' '}The difference is {result.evidence}.
              </p>
              {result.ciLower !== undefined && (
                <p className="mt-1 text-xs opacity-80">
                  95% confidence interval for the change: {fmt(result.ciLower)}{unit} to {fmt(result.ciUpper!)}{unit}.
                </p>
              )}
              {result.verdict === 'unknown_direction' && (
                <p className="mt-1 text-xs">SigmaSense can’t tell whether higher or lower is better for this metric. Set its baseline and target to get a verdict.</p>
              )}
              {result.verdict === 'no_change' && result.pValue! < 0.05 && (
                <p className="mt-1 text-xs">The difference is statistically real but too small to matter in practice (under 3%, or small against the normal variation).</p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
