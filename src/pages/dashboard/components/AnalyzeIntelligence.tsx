import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, ReferenceLine, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import ResponsiveContainer from '../../../components/common/ChartContainer';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveOrganizationId } from '../../../lib/activeOrganization';
import { olsRegression, pearson, type RegressionResult } from '../../../services/regression';

/**
 * DMAIC Analyze: multiple linear regression on the organization's own metrics.
 * Every number on this view is computed from metric_data at run time; with no
 * run (or not enough data) the view says so instead of showing results.
 */

interface MetricOption {
  id: string;
  name: string;
  unit: string | null;
}

type Granularity = 'day' | 'hour';

interface RunOutput {
  result: RegressionResult;
  outcome: MetricOption;
  predictors: MetricOption[];
  granularity: Granularity;
  correlation: number[][];
  labels: string[];
  periodStart: string;
  periodEnd: string;
}

const POINT_LIMIT = 5000;

function bucketKey(timestamp: string, granularity: Granularity): string {
  // ISO strings: 'YYYY-MM-DD' (10) or 'YYYY-MM-DDTHH' (13)
  return new Date(timestamp).toISOString().slice(0, granularity === 'day' ? 10 : 13);
}

function fmt(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '∞';
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 0.001 || abs >= 1e6)) return value.toExponential(2);
  return value.toFixed(digits);
}

function fmtP(p: number): string {
  return p < 0.001 ? '< 0.001' : p.toFixed(3);
}

function corrColor(r: number): string {
  const a = Math.min(1, Math.abs(r));
  return r >= 0 ? `rgba(14,116,144,${0.08 + a * 0.75})` : `rgba(225,29,72,${0.08 + a * 0.75})`;
}

export default function AnalyzeIntelligence() {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState<MetricOption[]>([]);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [outcomeId, setOutcomeId] = useState('');
  const [predictorIds, setPredictorIds] = useState<string[]>([]);
  const [granularity, setGranularity] = useState<Granularity>('day');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<RunOutput | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingMetrics(true);
      const orgId = await resolveOrganizationId(user?.id);
      if (!orgId) {
        if (!cancelled) setLoadingMetrics(false);
        return;
      }
      const { data } = await supabase
        .from('metrics')
        .select('id, name, unit')
        .eq('organization_id', orgId)
        .order('name');
      if (!cancelled) {
        setMetrics((data as MetricOption[]) ?? []);
        setLoadingMetrics(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const togglePredictor = (id: string) => {
    setPredictorIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const runAnalysis = async () => {
    const outcome = metrics.find((m) => m.id === outcomeId);
    const predictors = metrics.filter((m) => predictorIds.includes(m.id) && m.id !== outcomeId);
    if (!outcome || predictors.length === 0) return;

    setRunning(true);
    setError(null);
    setRun(null);
    try {
      const chosen = [outcome, ...predictors];
      // One query per metric so a dense series cannot crowd out the others.
      const series = await Promise.all(
        chosen.map(async (metric) => {
          const { data, error: queryError } = await supabase
            .from('metric_data')
            .select('value, timestamp')
            .eq('metric_id', metric.id)
            .order('timestamp', { ascending: false })
            .limit(POINT_LIMIT);
          if (queryError) throw new Error(queryError.message);
          const buckets = new Map<string, { sum: number; count: number }>();
          for (const row of data ?? []) {
            const value = Number(row.value);
            if (!Number.isFinite(value) || !row.timestamp) continue;
            const key = bucketKey(row.timestamp as string, granularity);
            const bucket = buckets.get(key) ?? { sum: 0, count: 0 };
            bucket.sum += value;
            bucket.count += 1;
            buckets.set(key, bucket);
          }
          return new Map(Array.from(buckets, ([key, b]) => [key, b.sum / b.count] as const));
        }),
      );

      const empty = chosen.filter((_, i) => series[i].size === 0).map((m) => m.name);
      if (empty.length) {
        setError(`No data points yet for: ${empty.join(', ')}.`);
        return;
      }

      // Keep only periods where every chosen metric has a value.
      const keys = Array.from(series[0].keys())
        .filter((key) => series.every((s) => s.has(key)))
        .sort();
      const y = keys.map((key) => series[0].get(key) as number);
      const xs = predictors.map((_, j) => keys.map((key) => series[j + 1].get(key) as number));
      const names = predictors.map((p) => p.name);

      const result = olsRegression(y, xs, names);
      if ('error' in result) {
        setError(
          keys.length === 0
            ? `These metrics never have data in the same ${granularity}. Try ${granularity === 'day' ? 'hourly' : 'daily'} matching or other metrics.`
            : result.error,
        );
        return;
      }

      const columns = [y, ...xs];
      const correlation = columns.map((a) => columns.map((b) => pearson(a, b)));
      setRun({
        result,
        outcome,
        predictors,
        granularity,
        correlation,
        labels: [outcome.name, ...names],
        periodStart: keys[0],
        periodEnd: keys[keys.length - 1],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The analysis could not be run.');
    } finally {
      setRunning(false);
    }
  };

  const summary = useMemo(() => {
    if (!run) return [];
    const { result, outcome } = run;
    const lines: string[] = [];
    const pct = (result.rSquared * 100).toFixed(1);
    lines.push(
      result.fPValue < 0.05
        ? `Together the predictors explain ${pct}% of the variation in ${outcome.name} (F-test p ${fmtP(result.fPValue)}), so the relationship is unlikely to be chance.`
        : `The predictors explain ${pct}% of the variation in ${outcome.name}, but the model is not statistically significant (p ${fmtP(result.fPValue)}). Treat these drivers as unconfirmed.`,
    );
    const drivers = result.coefficients
      .filter((c) => c.standardizedBeta !== null && c.pValue < 0.05)
      .sort((a, b) => Math.abs(b.standardizedBeta ?? 0) - Math.abs(a.standardizedBeta ?? 0));
    if (drivers.length) {
      const top = drivers[0];
      lines.push(
        `Strongest significant driver: ${top.name}. Each 1-unit increase goes with a ${fmt(Math.abs(top.coefficient))} ${outcome.unit ?? 'unit'} ${top.coefficient >= 0 ? 'increase' : 'decrease'} in ${outcome.name}, holding the others constant.`,
      );
    } else {
      lines.push('No single predictor is significant at the 5% level.');
    }
    const collinear = result.coefficients.filter((c) => (c.vif ?? 0) > 5).map((c) => c.name);
    if (collinear.length) lines.push(`High multicollinearity (VIF > 5) for ${collinear.join(', ')}: their individual effects are hard to separate.`);
    if (result.durbinWatson < 1.5 || result.durbinWatson > 2.5) {
      lines.push(`Durbin-Watson is ${result.durbinWatson.toFixed(2)}, which suggests autocorrelated residuals (common in time series). p-values may look stronger than they are.`);
    }
    if (result.n < 30) lines.push(`Only ${result.n} matched periods: results can shift a lot as more data arrives.`);
    lines.push('Regression shows association, not proof of cause. Confirm a driver with a controlled change before acting on it.');
    return lines;
  }, [run]);

  const residualPoints = run ? run.result.fitted.map((f, i) => ({ fitted: f, residual: run.result.residuals[i] })) : [];
  const canRun = Boolean(outcomeId) && predictorIds.filter((id) => id !== outcomeId).length > 0 && !running;

  return (
    <div className="space-y-6">
      {/* Setup */}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Driver analysis</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              Multiple linear regression on your organization's metrics. Pick the outcome you want to improve and the metrics
              that might drive it; values are matched by {granularity === 'day' ? 'day' : 'hour'}.
            </p>
          </div>
        </div>

        {loadingMetrics ? (
          <p className="text-sm text-slate-500">Loading metrics…</p>
        ) : metrics.length < 2 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center">
            <p className="text-sm font-medium text-slate-700">At least two metrics with data are needed.</p>
            <p className="text-sm text-slate-500 mt-1">Import data in Data Integration and map it through an ETL pipeline first.</p>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Outcome (Y)</span>
                <select
                  value={outcomeId}
                  onChange={(e) => {
                    setOutcomeId(e.target.value);
                    setPredictorIds((prev) => prev.filter((id) => id !== e.target.value));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"
                >
                  <option value="">Choose a metric…</option>
                  {metrics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">Match values by</legend>
                <div className="mt-1 inline-flex rounded-lg border border-slate-300 p-0.5">
                  {(['day', 'hour'] as Granularity[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      aria-pressed={granularity === g}
                      className={`px-3 py-1.5 text-sm rounded-md cursor-pointer ${granularity === g ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                    >
                      {g === 'day' ? 'Day' : 'Hour'}
                    </button>
                  ))}
                </div>
              </fieldset>
              <button
                type="button"
                onClick={runAnalysis}
                disabled={!canRun}
                className="w-full rounded-lg bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {running ? 'Running…' : 'Run regression'}
              </button>
            </div>

            <fieldset className="lg:col-span-2">
              <legend className="text-sm font-medium text-slate-700">Predictors (X)</legend>
              <div className="mt-1 grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
                {metrics
                  .filter((m) => m.id !== outcomeId)
                  .map((m) => (
                    <label key={m.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={predictorIds.includes(m.id)}
                        onChange={() => togglePredictor(m.id)}
                        className="h-4 w-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                      />
                      <span className="truncate" title={m.name}>
                        {m.name}
                      </span>
                    </label>
                  ))}
              </div>
            </fieldset>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {error}
          </p>
        )}
      </div>

      {!run ? (
        !error && metrics.length >= 2 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No analysis yet</p>
            <p className="text-sm text-slate-500 mt-1">Results appear here after you run a regression on your data.</p>
          </div>
        )
      ) : (
        <>
          {/* Model fit */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Matched periods', value: String(run.result.n), note: `${run.periodStart} → ${run.periodEnd}` },
              { label: 'R²', value: run.result.rSquared.toFixed(3), note: `${(run.result.rSquared * 100).toFixed(1)}% of variation explained` },
              { label: 'Adjusted R²', value: run.result.adjustedRSquared.toFixed(3), note: `Penalised for ${run.result.predictors} predictor(s)` },
              { label: 'F-test p-value', value: fmtP(run.result.fPValue), note: `F = ${fmt(run.result.fStatistic, 2)}` },
              { label: 'Durbin-Watson', value: run.result.durbinWatson.toFixed(2), note: 'About 2 means independent residuals' },
            ].map((card) => (
              <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium text-slate-500">{card.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{card.value}</p>
                <p className="mt-1 text-xs text-slate-500">{card.note}</p>
              </div>
            ))}
          </div>

          {/* Interpretation */}
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h4 className="text-sm font-semibold text-slate-900 mb-3">What the results say</h4>
            <ul className="space-y-2">
              {summary.map((line) => (
                <li key={line} className="flex gap-2 text-sm text-slate-700">
                  <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-cyan-700" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Coefficients */}
          <div className="bg-white rounded-xl border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h4 className="text-sm font-semibold text-slate-900">Coefficients</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Outcome: {run.outcome.name}
                {run.outcome.unit ? ` (${run.outcome.unit})` : ''} · 95% confidence intervals
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="px-6 py-2">Variable</th>
                    <th className="px-3 py-2 text-right">Coefficient</th>
                    <th className="px-3 py-2 text-right">Std. error</th>
                    <th className="px-3 py-2 text-right">t</th>
                    <th className="px-3 py-2 text-right">p-value</th>
                    <th className="px-3 py-2 text-right">95% CI</th>
                    <th className="px-3 py-2 text-right">Std. β</th>
                    <th className="px-6 py-2 text-right">VIF</th>
                  </tr>
                </thead>
                <tbody>
                  {run.result.coefficients.map((c) => (
                    <tr key={c.name} className="border-b border-slate-50 last:border-0">
                      <td className="px-6 py-2.5 font-medium text-slate-800">{c.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(c.coefficient)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{fmt(c.standardError)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{fmt(c.tStatistic, 2)}</td>
                      <td className={`px-3 py-2.5 text-right tabular-nums ${c.pValue < 0.05 ? 'font-semibold text-cyan-800' : 'text-slate-500'}`}>
                        {fmtP(c.pValue)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                        {fmt(c.ci95[0])} to {fmt(c.ci95[1])}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{c.standardizedBeta === null ? '—' : fmt(c.standardizedBeta, 2)}</td>
                      <td className={`px-6 py-2.5 text-right tabular-nums ${(c.vif ?? 0) > 5 ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>
                        {c.vif === null ? '—' : fmt(c.vif, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="px-6 py-3 text-xs text-slate-500 border-t border-slate-100">
              p-values below 0.05 are highlighted. VIF above 5 (red) means a predictor overlaps heavily with the others.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Residuals */}
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h4 className="text-sm font-semibold text-slate-900">Residuals vs fitted</h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-3">A random cloud around zero means the linear model fits; a curve or funnel means it does not.</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke="#e2e8f0" />
                    <XAxis type="number" dataKey="fitted" name="Fitted" tick={{ fontSize: 11 }} tickFormatter={(v) => fmt(v, 1)} />
                    <YAxis type="number" dataKey="residual" name="Residual" tick={{ fontSize: 11 }} tickFormatter={(v) => fmt(v, 1)} />
                    <ReferenceLine y={0} stroke="#64748b" strokeDasharray="4 4" />
                    <Tooltip formatter={(v: number) => fmt(v)} />
                    <Scatter data={residualPoints} fill="#0e7490" fillOpacity={0.6} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Correlations */}
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h4 className="text-sm font-semibold text-slate-900">Correlation matrix</h4>
              <p className="text-xs text-slate-500 mt-0.5 mb-3">Pearson r between the matched series. Blue is positive, red negative.</p>
              <div className="overflow-x-auto">
                <table className="text-xs">
                  <thead>
                    <tr>
                      <th />
                      {run.labels.map((l, i) => (
                        <th key={l} className="px-1 pb-1 font-medium text-slate-500" title={l}>
                          {i === 0 ? 'Y' : `X${i}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {run.correlation.map((row, i) => (
                      <tr key={run.labels[i]}>
                        <th className="pr-2 text-left font-medium text-slate-600 whitespace-nowrap max-w-[12rem] truncate" title={run.labels[i]}>
                          {i === 0 ? 'Y' : `X${i}`} · {run.labels[i]}
                        </th>
                        {row.map((r, j) => (
                          <td key={j} className="p-0.5">
                            <div
                              className={`flex h-9 w-12 items-center justify-center rounded tabular-nums ${Math.abs(r) > 0.6 ? 'text-white' : 'text-slate-800'}`}
                              style={{ background: corrColor(r) }}
                            >
                              {r.toFixed(2)}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
