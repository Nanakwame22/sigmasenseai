import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SPCChart from '../../components/feature/SPCChart';
import ControlPlanManager from '../../components/feature/ControlPlanManager';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { controlReport, validReading, type Reading } from '../../lib/reporting';
import { timeAgo, type DataFreshness } from '../../hooks/useDataFreshness';

interface MetricOption { id: string; name: string; unit: string; target_value: number | null }

function formatMetricValue(value: number, unit: string) {
  return value.toLocaleString(undefined, { maximumSignificantDigits: 6 }) + (unit === '%' ? '%' : unit ? ' ' + unit : '');
}

export default function ControlPage() {
  const { organizationId } = useAuth();
  return organizationId ? <WorkspaceControl key={organizationId} organizationId={organizationId} /> : <p>Select a workspace to view Control.</p>;
}

function WorkspaceControl({ organizationId }: { organizationId: string }) {
  const [availableMetrics, setMetrics] = useState<MetricOption[]>([]);
  const [choice, setChoice] = useState('');
  const [snapshot, setSnapshot] = useState<{ id: string; points: Reading[]; status?: DataFreshness['metrics'][string] }>();
  const [error, setError] = useState(false);
  const [revision, refresh] = useState(0);
  const selectedMetric = availableMetrics.find(m => m.id === choice) ?? availableMetrics[0];
  const selectedMetricId = selectedMetric?.id ?? '';

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const metrics = await supabase.from('metrics').select('id, name, unit, target_value')
        .eq('organization_id', organizationId).order('created_at', { ascending: false });
      if (cancelled) return;
      if (metrics.error) throw metrics.error;
      const options = metrics.data ?? [];
      setMetrics(options);
      const id = options.find(m => m.id === choice)?.id ?? options[0]?.id;
      if (!id) {
        setSnapshot({ id: '', points: [] });
        return;
      }
      const [rows, freshness] = await Promise.all([
        supabase.from('metric_data').select('value, timestamp').eq('organization_id', organizationId)
          .eq('metric_id', id).order('timestamp', { ascending: false }).limit(100),
        supabase.rpc('ss_data_freshness', { p_org: organizationId }),
      ]);
      if (cancelled) return;
      if (rows.error) throw rows.error;
      const seen = new Set<number>();
      const points: Reading[] = [];
      for (const row of rows.data ?? []) {
        const time = Date.parse(row.timestamp);
        if (!validReading(row) || seen.has(time)) continue;
        seen.add(time);
        points.push({ value: Number(row.value), timestamp: row.timestamp });
      }
      const status = freshness.error ? undefined : (freshness.data as DataFreshness | null)?.metrics?.[id];
      setSnapshot({ id, points: points.reverse(), status });
    }
    load().catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [organizationId, choice, revision]);

  const unit = selectedMetric?.unit || '';
  const seriesPoints = snapshot?.id === selectedMetricId ? snapshot.points : [];
  const latest = seriesPoints[seriesPoints.length - 1];
  const report = controlReport(seriesPoints, snapshot?.status, selectedMetric?.name || '', selectedMetric?.target_value ?? null);
  const controlPlanLimits = report.limits;

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-700">DMAIC / Control</p>
          <h1 className="text-2xl font-bold text-slate-900">Control Phase</h1>
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold">Metric
          <select value={selectedMetricId} disabled={!selectedMetric} className="rounded-lg border p-2 max-w-xs"
            onChange={e => { setSnapshot(undefined); setError(false); setChoice(e.target.value); }}>
            {availableMetrics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <button className="rounded-lg bg-teal-700 text-white px-4 py-2" onClick={() => {
          setError(false); setSnapshot(undefined); refresh(n => n + 1);
        }}>Refresh</button>
      </header>
      {error ? <p role="alert">Control data unavailable. Refresh to retry.</p>
        : !snapshot ? <p role="status">Loading readings…</p>
        : !selectedMetric ? <Link to="/dashboard/metrics">Add a metric to start monitoring →</Link>
        : <>
          <section className="bg-white border rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-bold">{selectedMetric.name}</h2>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div><dt>Last recorded value</dt><dd className="text-xl font-semibold">{latest ? formatMetricValue(latest.value, unit) : '—'}</dd>
                {latest && <time dateTime={latest.timestamp}>{timeAgo(latest.timestamp)}</time>}</div>
              <div><dt>Target</dt><dd className="text-xl font-semibold">{selectedMetric.target_value ? formatMetricValue(selectedMetric.target_value, unit) : '—'}</dd>{report.comparison && <p>{report.comparison}</p>}</div>
              <div><dt>Readings in this window</dt><dd className="text-xl font-semibold">{seriesPoints.length}</dd>Up to 100 most recent records</div>
            </dl>
            {report.reason ? <p className="rounded-xl bg-amber-50 text-amber-900 p-4" role="status">{report.reason}</p>
              : <p role="status">Individual chart · {report.signals} of {seriesPoints.length} readings triggered Nelson rules. Review these signals separately from target attainment.</p>}
            <nav className="flex flex-wrap gap-5 text-teal-700 font-medium">
              <Link to="/dashboard/metrics">Manage readings</Link>
              <Link to="/dashboard/advanced-forecasting">Open forecasting</Link>
              <Link to="/dashboard/audit-log">View audit log</Link>
            </nav>
          </section>
          {controlPlanLimits && <section className="bg-white border rounded-2xl p-6">
            <h2 className="text-xl font-bold mb-4">Statistical Process Control Lab</h2>
            <SPCChart key={selectedMetricId} points={seriesPoints} unit={unit} />
          </section>}
          <div className="bg-white/80 backdrop-blur-sm rounded-2xl p-6 sm:p-8 border border-slate-200/60">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900 mb-1">Reaction limits</h2>
                <p className="text-sm text-slate-600">{selectedMetric?.name} · {seriesPoints.length} valid readings</p>
              </div>
              <Link to="/dashboard/alerts" className="inline-flex items-center px-4 py-2 bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 text-sm font-semibold rounded-lg whitespace-nowrap">
                <i className="ri-notification-3-line mr-2" aria-hidden="true"></i>
                Set up alerts
              </Link>
            </div>
            {controlPlanLimits ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-3 pr-4 font-medium">Signal</th>
                      <th className="py-3 pr-4 font-medium">Limit</th>
                      <th className="py-3 font-medium">Suggested reaction</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-700">
                    <tr className="border-b border-slate-100">
                      <td className="py-3 pr-4 font-medium text-slate-900">Point above upper control limit</td>
                      <td className="py-3 pr-4 tabular-nums">&gt; {formatMetricValue(controlPlanLimits.ucl, unit)}</td>
                      <td className="py-3">Stop and find the special cause before the next reading</td>
                    </tr>
                    <tr className="border-b border-slate-100">
                      <td className="py-3 pr-4 font-medium text-slate-900">Point below lower control limit</td>
                      <td className="py-3 pr-4 tabular-nums">&lt; {formatMetricValue(controlPlanLimits.lcl, unit)}</td>
                      <td className="py-3">Investigate; confirm whether the change is a real improvement</td>
                    </tr>
                    <tr className="border-b border-slate-100">
                      <td className="py-3 pr-4 font-medium text-slate-900">Moving range above its limit</td>
                      <td className="py-3 pr-4 tabular-nums">&gt; {formatMetricValue(controlPlanLimits.mrUcl, unit)}</td>
                      <td className="py-3">Check for a sudden jump between consecutive readings</td>
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-900">Run-rule signal (Nelson 2–8)</td>
                      <td className="py-3 pr-4 tabular-nums">Center {formatMetricValue(controlPlanLimits.center, unit)}</td>
                      <td className="py-3">Look for a shift or trend; see the rules table above</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-600">Automatic limits are unavailable for this series.</p>
            )}

            <div className="mt-8 pt-6 border-t border-slate-200">
              <ControlPlanManager
                organizationId={organizationId}
                metrics={availableMetrics}
                suggested={controlPlanLimits && selectedMetricId ? { metricId: selectedMetricId, lcl: controlPlanLimits.lcl, ucl: controlPlanLimits.ucl } : null}
              />
            </div>
          </div>

        </>}
    </div>
  );
}
