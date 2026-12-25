// AIM Impact: the money your teams have recorded, and where key metrics are
// heading. Savings appear only where someone entered them; forecasts come from
// the tested models in services/forecasting.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import ResponsiveContainer from '../../../components/common/ChartContainer';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { loadImpactLedger, saveExpectedSavings, type ImpactLedger } from '../../../services/aimImpact';
import { buildForecast, MODEL_LABELS, type ForecastModelKey, type ForecastResult } from '../../../services/forecasting';
import { AIMEmptyState, AIMMetricTiles, AIMPanel, AIMSectionIntro } from './AIMSectionSystem';
import ValidatedSavings from './ValidatedSavings';

const money = (v: number) => `$${Math.round(v).toLocaleString()}`;

interface MetricOption {
  id: string;
  name: string;
  unit: string | null;
  target: number | null;
  points: Array<{ timestamp: string; value: number }>;
}

function SavingsInput({ projectId, value, onSaved }: { projectId: string; value: number | null; onSaved: () => void }) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(value === null ? '' : String(value)), [value]);

  const commit = async () => {
    const cleaned = draft.replace(/[$,\s]/g, '');
    const next = cleaned === '' ? null : Number(cleaned);
    if (next !== null && (!Number.isFinite(next) || next < 0)) {
      showToast('Enter a yearly amount in dollars, or leave it blank.', 'warning');
      return;
    }
    if (next === value) return;
    setSaving(true);
    const { error } = await saveExpectedSavings(projectId, next);
    setSaving(false);
    if (error) {
      showToast(error.code === '42501' ? 'Only process owners and admins can change project savings.' : 'Could not save. Try again.', 'error');
      setDraft(value === null ? '' : String(value));
      return;
    }
    showToast('Expected savings saved.', 'success');
    onSaved();
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-brand-500">$</span>
      <input
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        placeholder="Not recorded"
        aria-label="Expected savings per year"
        className="w-36 rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-brand-900 focus:outline-none focus:ring-2 focus:ring-ai-400"
        disabled={saving}
      />
      <span className="text-xs text-brand-500">/ year</span>
    </div>
  );
}

export default function ImpactSection() {
  const { organizationId } = useAuth();
  const [ledger, setLedger] = useState<ImpactLedger | null>(null);
  const [metrics, setMetrics] = useState<MetricOption[]>([]);
  const [metricId, setMetricId] = useState('');
  const [model, setModel] = useState<ForecastModelKey>('linear');
  const [loading, setLoading] = useState(true);

  const refreshLedger = useCallback(async () => {
    if (!organizationId) return;
    setLedger(await loadImpactLedger(organizationId));
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId) return;
    (async () => {
      setLoading(true);
      await refreshLedger();
      const { data: ms } = await supabase
        .from('metrics')
        .select('id, name, unit, target_value, tags')
        .eq('organization_id', organizationId)
        .order('name');
      const options: MetricOption[] = [];
      for (const m of ms ?? []) {
        if ((m.tags ?? []).includes('cpi-bridge')) continue;
        const { data: pts } = await supabase
          .from('metric_data')
          .select('timestamp, value')
          .eq('metric_id', m.id)
          .order('timestamp', { ascending: false })
          .limit(120);
        if ((pts?.length ?? 0) >= 10) {
          options.push({
            id: m.id,
            name: m.name,
            unit: m.unit,
            target: m.target_value === null ? null : Number(m.target_value),
            points: [...(pts ?? [])].reverse().map((p) => ({ timestamp: p.timestamp, value: Number(p.value) })),
          });
        }
      }
      setMetrics(options);
      setMetricId((cur) => cur || options[0]?.id || '');
      setLoading(false);
    })();
  }, [organizationId, refreshLedger]);

  const selected = metrics.find((m) => m.id === metricId) ?? null;
  const forecast: ForecastResult | null = useMemo(() => {
    if (!selected) return null;
    try {
      return buildForecast(selected.points, model, 14, 0.95);
    } catch {
      return null;
    }
  }, [selected, model]);

  const chartData = useMemo(() => {
    if (!forecast) return [];
    const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const hist = forecast.historical.slice(-45).map((p) => ({ label: fmt(p.date), actual: p.value }));
    const last = forecast.historical[forecast.historical.length - 1];
    const bridge = { label: fmt(last.date), actual: last.value, forecast: last.value, range: [last.value, last.value] as [number, number] };
    const ahead = forecast.forecast.map((p) => ({ label: fmt(p.date), forecast: p.value, range: [p.lower, p.upper] as [number, number] }));
    return [...hist.slice(0, -1), bridge, ...ahead];
  }, [forecast]);

  if (loading) {
    return <div className="py-20 text-center text-sm text-brand-500">Loading impact…</div>;
  }

  const t = ledger?.totals;
  const realProjects = (ledger?.projects ?? []).filter((p) => !p.isSample);
  const kaizenWithMoney = (ledger?.kaizen ?? []).filter((k) => k.estimatedSavings !== null || k.costEstimate !== null || k.actualCost !== null);
  const anySavings = (t?.projectsWithSavings ?? 0) > 0 || kaizenWithMoney.length > 0;

  return (
    <div className="space-y-6">
      <AIMSectionIntro
        eyebrow="Impact"
        title="Recorded value and where key metrics are heading"
        description="Validated savings are proven against your data; expected savings are your team's own estimates. Forecasts are tested on recent readings before they are shown."
      />

      <ValidatedSavings projects={realProjects} />

      <AIMMetricTiles
        items={[
          { label: 'Expected savings, in progress', value: t && t.projectsWithSavings ? money(t.activeExpected) : '—', detail: 'Per year, as recorded on open projects' },
          { label: 'Expected savings, completed', value: t && t.completedExpected ? money(t.completedExpected) : '—', detail: 'Per year, on completed projects' },
          { label: 'Projects without a figure', value: String(t?.projectsWithoutSavings ?? 0), detail: 'Add one below to include it' },
          {
            label: 'Kaizen & CAPA net',
            value: kaizenWithMoney.length ? money((t?.kaizenSavings ?? 0) - (t?.kaizenCost ?? 0)) : '—',
            detail: kaizenWithMoney.length ? `${money(t?.kaizenSavings ?? 0)} savings − ${money(t?.kaizenCost ?? 0)} cost` : 'No savings or costs recorded',
          },
        ]}
      />

      <AIMPanel
        title="Expected savings (estimates)"
        description="Enter each project's expected yearly savings. These are your team's estimates, not checked against data; validated savings are above."
        icon="ri-briefcase-4-line"
        accentClass="from-brand-600 to-ai-600"
      >
        {realProjects.length === 0 ? (
          <AIMEmptyState
            icon="ri-briefcase-4-line"
            title="No improvement projects yet"
            description="Start a DMAIC project, then record its expected savings here."
            action={<Link to="/dashboard/dmaic" className="text-sm font-semibold text-ai-600 hover:underline">Start a project</Link>}
          />
        ) : (
          <div className="divide-y divide-brand-100">
            {realProjects.map((p) => (
              <div key={p.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <div className="font-semibold text-brand-900">{p.name}</div>
                  <div className="mt-0.5 text-xs text-brand-500 capitalize">{[p.status, p.phase && `${p.phase} phase`].filter(Boolean).join(' · ')}</div>
                </div>
                <SavingsInput projectId={p.id} value={p.expectedSavings} onSaved={refreshLedger} />
              </div>
            ))}
          </div>
        )}
        {!anySavings && realProjects.length > 0 && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            No savings have been recorded yet, so AIM shows no dollar figures. Earlier versions showed estimated savings and ROI that were not based on your data.
          </p>
        )}
      </AIMPanel>

      {kaizenWithMoney.length > 0 && (
        <AIMPanel title="Kaizen & CAPA" description="Savings and costs recorded on improvement ideas and corrective actions." icon="ri-lightbulb-flash-line">
          <div className="divide-y divide-brand-100 text-sm">
            {kaizenWithMoney.map((k) => (
              <div key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-medium text-brand-900">{k.title}</div>
                  <div className="text-xs uppercase tracking-wide text-brand-500">{k.type} · {k.status}</div>
                </div>
                <div className="flex gap-6 tabular-nums text-brand-700">
                  <span>Savings {k.estimatedSavings !== null ? money(k.estimatedSavings) : '—'}</span>
                  <span>Cost {k.actualCost !== null ? `${money(k.actualCost)} actual` : k.costEstimate !== null ? `${money(k.costEstimate)} est.` : '—'}</span>
                </div>
              </div>
            ))}
          </div>
        </AIMPanel>
      )}

      <AIMPanel
        title="Where key metrics are heading"
        description="The next 14 readings, with a 95% range. Each forecast is first tested on the newest readings the model did not see."
        icon="ri-line-chart-line"
        accentClass="from-ai-500 to-sapphire-600"
      >
        {metrics.length === 0 ? (
          <AIMEmptyState
            icon="ri-line-chart-line"
            title="Not enough history to forecast"
            description="A metric needs at least 10 readings before AIM forecasts it."
            action={<Link to="/dashboard/metrics" className="text-sm font-semibold text-ai-600 hover:underline">Go to Metrics</Link>}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={metricId}
                onChange={(e) => setMetricId(e.target.value)}
                aria-label="Metric to forecast"
                className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-brand-900"
              >
                {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as ForecastModelKey)}
                aria-label="Forecast model"
                className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-brand-900"
              >
                {(Object.keys(MODEL_LABELS) as ForecastModelKey[]).map((k) => <option key={k} value={k}>{MODEL_LABELS[k]}</option>)}
              </select>
            </div>

            {forecast && selected && (
              <>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} interval="preserveStartEnd" minTickGap={24} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={48} domain={['auto', 'auto']} />
                      <Tooltip formatter={(v: any, name: string) => [Array.isArray(v) ? `${Number(v[0]).toFixed(1)} – ${Number(v[1]).toFixed(1)}` : Number(v).toFixed(1), name]} />
                      <Area dataKey="range" name="95% range" stroke="none" fill="#5eead4" fillOpacity={0.35} />
                      <Line dataKey="actual" name="Actual" stroke="#0f172a" strokeWidth={2} dot={false} />
                      <Line dataKey="forecast" name="Forecast" stroke="#0d9488" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                      {selected.target !== null && <ReferenceLine y={selected.target} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Target', fontSize: 11, fill: '#b45309', position: 'insideTopRight' }} />}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-sm text-brand-700">
                  {forecast.accuracy
                    ? <>Tested on the {forecast.accuracy.holdout_points} newest readings, this model was off by {forecast.accuracy.mape !== null ? `${forecast.accuracy.mape}%` : `${forecast.accuracy.mae}${selected.unit ? ` ${selected.unit}` : ''}`} on average (R² {forecast.accuracy.r_squared} on unseen readings{Number(forecast.accuracy.r_squared) <= 0.1 ? ', so it does little better than the average' : ''}).</>
                    : 'Accuracy could not be tested on this history.'}
                  {' '}Readings are about {forecast.stepDays >= 1 ? `${Math.round(forecast.stepDays)} day${Math.round(forecast.stepDays) === 1 ? '' : 's'}` : `${Math.round(forecast.stepDays * 24)} hours`} apart; the forecast continues from the last one ({new Date(forecast.historical[forecast.historical.length - 1].date).toLocaleDateString()}).
                </p>
              </>
            )}
          </div>
        )}
      </AIMPanel>
    </div>
  );
}
