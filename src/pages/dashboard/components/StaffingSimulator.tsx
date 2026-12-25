// Staffing what-if: "if we add one nurse from 2 to 6pm, what happens to
// waits?" An hour-by-hour queueing model fitted to the workspace's own
// arrivals, throughput and utilization data.
import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import ResponsiveContainer from '../../../components/common/ChartContainer';
import { supabase } from '../../../lib/supabase';
import { applyScenario, fitModel, hourlyProfile, simulateDay, type FitResult } from '../../../../supabase/functions/_shared/queue.ts';

interface MetricRow { id: string; name: string; unit: string | null }
type Reading = { value: number; timestamp: string };

const LOOKBACK_DAYS = 90;
const fmtHour = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
const mins = (m: number) => (m >= 600 ? '10h+' : m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)} min`);
const guess = (ms: MetricRow[], re: RegExp) => ms.find((m) => re.test(m.name.toLowerCase()))?.id ?? '';

export default function StaffingSimulator({ organizationId }: { organizationId: string }) {
  const [metrics, setMetrics] = useState<MetricRow[]>([]);
  const [ids, setIds] = useState({ arrivals: '', treated: '', utilization: '', wait: '' });
  const [staff, setStaff] = useState('10');
  const [fallbackRate, setFallbackRate] = useState('');
  const [scenario, setScenario] = useState({ staffChange: '1', fromHour: '14', toHour: '18', arrivalsChangePct: '0' });
  const [data, setData] = useState<Record<string, Reading[]>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.from('metrics').select('id, name, unit').eq('organization_id', organizationId).order('name').then(({ data: ms }) => {
      const list = (ms ?? []) as MetricRow[];
      setMetrics(list);
      setIds({
        arrivals: guess(list, /arriv|census|visits|admissions/),
        treated: guess(list, /treated|discharg|throughput|seen/),
        utilization: guess(list, /utili[sz]ation/),
        wait: guess(list, /wait/),
      });
    });
  }, [organizationId]);

  // Read the chosen metrics' recent readings.
  useEffect(() => {
    const chosen = [...new Set(Object.values(ids).filter(Boolean))];
    if (!chosen.length) { setData({}); return; }
    let live = true;
    setLoading(true);
    (async () => {
      const out: Record<string, Reading[]> = {};
      for (const id of chosen) {
        const { data: last } = await supabase.from('metric_data').select('timestamp').eq('metric_id', id).order('timestamp', { ascending: false }).limit(1).maybeSingle();
        if (!last) { out[id] = []; continue; }
        const from = new Date(Date.parse(last.timestamp) - LOOKBACK_DAYS * 86_400_000).toISOString();
        const { data: rs } = await supabase.from('metric_data').select('value, timestamp').eq('metric_id', id).gte('timestamp', from).order('timestamp').limit(5000);
        out[id] = (rs ?? []) as Reading[];
      }
      if (live) { setData(out); setLoading(false); }
    })();
    return () => { live = false; };
  }, [ids]);

  const fit: FitResult | { error: string } | null = useMemo(() => {
    if (!ids.arrivals || !data[ids.arrivals]) return null;
    return fitModel({
      arrivals: data[ids.arrivals],
      treated: ids.treated ? data[ids.treated] : undefined,
      utilization: ids.utilization ? data[ids.utilization] : undefined,
      staff: Math.max(0, Number(staff) || 0),
      serviceRateFallback: Number(fallbackRate) || undefined,
    });
  }, [ids, data, staff, fallbackRate]);

  const sim = useMemo(() => {
    if (!fit || 'error' in fit) return null;
    const s = {
      staffChange: Number(scenario.staffChange) || 0,
      fromHour: Number(scenario.fromHour), toHour: Number(scenario.toHour),
      arrivalsChangePct: Number(scenario.arrivalsChangePct) || 0,
    };
    const before = simulateDay(fit.hours, fit.mu);
    const after = simulateDay(applyScenario(fit.hours, s), fit.mu);
    // Model check against observed waits, hour by hour.
    let check: { observed: number; modelled: number; hours: number } | null = null;
    if (ids.wait && data[ids.wait]?.length) {
      const obs = hourlyProfile(data[ids.wait]);
      const pairs = before.hours.filter((h) => obs.has(h.hour));
      if (pairs.length >= 3) {
        check = {
          observed: pairs.reduce((a, h) => a + obs.get(h.hour)!, 0) / pairs.length,
          modelled: pairs.reduce((a, h) => a + h.waitMinutes, 0) / pairs.length,
          hours: pairs.length,
        };
      }
    }
    return { before, after, check };
  }, [fit, scenario, ids.wait, data]);

  const chart = sim ? sim.before.hours.map((h, i) => ({
    hour: fmtHour(h.hour),
    Today: Math.round(h.waitMinutes),
    Scenario: Math.round(sim.after.hours[i].waitMinutes),
  })) : [];

  const select = (key: keyof typeof ids, label: string, optional = false) => (
    <label className="text-xs font-medium text-gray-700">
      {label}
      <select value={ids[key]} onChange={(e) => setIds({ ...ids, [key]: e.target.value })}
        className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
        <option value="">{optional ? 'None' : 'Choose…'}</option>
        {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  );
  const hours = Array.from({ length: 24 }, (_, h) => h);

  return (
    <section aria-labelledby="staffing-sim-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 id="staffing-sim-heading" className="text-base font-semibold text-gray-900">Staffing and wait-time simulator</h2>
      <p className="mt-1 text-sm text-gray-600">
        See how waits respond to staffing and demand, hour by hour. The model uses your arrivals by hour and works out how fast each staff member clears patients from throughput and utilization. When demand outruns staff, the backlog carries into the next hours.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {select('arrivals', 'Arrivals per hour')}
        {select('treated', 'Patients treated per hour', true)}
        {select('utilization', 'Staff utilization', true)}
        {select('wait', 'Observed wait (to check the model)', true)}
        <label className="text-xs font-medium text-gray-700">
          Staff on duty now
          <input inputMode="numeric" value={staff} onChange={(e) => setStaff(e.target.value)}
            className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900" />
        </label>
        {fit && !('error' in fit) && fit.muSource === 'data' ? null : (
          <label className="text-xs font-medium text-gray-700">
            Patients one staff member clears per hour
            <input inputMode="decimal" value={fallbackRate} onChange={(e) => setFallbackRate(e.target.value)} placeholder="e.g. 3"
              className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900" />
          </label>
        )}
      </div>

      <fieldset className="mt-4 rounded-lg border border-gray-200 p-3">
        <legend className="px-1 text-xs font-semibold text-gray-800">Scenario</legend>
        <div className="flex flex-wrap items-end gap-3 text-xs font-medium text-gray-700">
          <label>Change staff by
            <input inputMode="numeric" value={scenario.staffChange} onChange={(e) => setScenario({ ...scenario, staffChange: e.target.value })}
              className="mt-1 block min-h-[40px] w-20 rounded-lg border border-gray-300 px-3 text-sm text-gray-900" />
          </label>
          <label>from
            <select value={scenario.fromHour} onChange={(e) => setScenario({ ...scenario, fromHour: e.target.value })}
              className="mt-1 block min-h-[40px] rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900">
              {hours.map((h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </select>
          </label>
          <label>to
            <select value={scenario.toHour} onChange={(e) => setScenario({ ...scenario, toHour: e.target.value })}
              className="mt-1 block min-h-[40px] rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900">
              {hours.map((h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </select>
          </label>
          <label>Arrivals change (%)
            <input inputMode="numeric" value={scenario.arrivalsChangePct} onChange={(e) => setScenario({ ...scenario, arrivalsChangePct: e.target.value })}
              className="mt-1 block min-h-[40px] w-24 rounded-lg border border-gray-300 px-3 text-sm text-gray-900" />
          </label>
        </div>
      </fieldset>

      <div className="mt-4" role="status">
        {loading ? <p className="text-sm text-gray-500">Reading the data…</p>
          : !fit ? <p className="text-sm text-gray-600">Choose an arrivals metric to start.</p>
          : 'error' in fit ? <p className="text-sm text-amber-800">{fit.error}</p>
          : sim && (
            <>
              <p className="text-xs text-gray-500">{fit.muNote} {fit.hours.length} hours of the day have arrivals data.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                {[
                  ['Average wait', mins(sim.before.avgWait), mins(sim.after.avgWait)],
                  ['Peak wait', `${mins(sim.before.peakWait)}${sim.before.peakHour !== null ? ` at ${fmtHour(sim.before.peakHour)}` : ''}`, `${mins(sim.after.peakWait)}${sim.after.peakHour !== null ? ` at ${fmtHour(sim.after.peakHour)}` : ''}`],
                  ['Hours over capacity', String(sim.before.overCapacityHours), String(sim.after.overCapacityHours)],
                  ['Still waiting at end of day', String(Math.round(sim.before.endBacklog)), String(Math.round(sim.after.endBacklog))],
                ].map(([label, a, b]) => (
                  <div key={label} className="rounded-lg border border-gray-200 p-3">
                    <div className="text-xs text-gray-500">{label}</div>
                    <div className="mt-1 text-sm text-gray-700">Today <strong className="text-gray-900">{a}</strong></div>
                    <div className="text-sm text-teal-800">Scenario <strong>{b}</strong></div>
                  </div>
                ))}
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="hour" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} label={{ value: 'Wait (min)', angle: -90, position: 'insideLeft', fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="Today" stroke="#64748b" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Scenario" stroke="#0f766e" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {sim.check ? (
                <p className="mt-2 text-xs text-gray-600">
                  Model check: across {sim.check.hours} hours the model gives an average wait of {mins(sim.check.modelled)}; the observed average is {mins(sim.check.observed)}.
                  {Math.abs(sim.check.modelled - sim.check.observed) > Math.max(5, sim.check.observed * 0.3)
                    ? ' They differ a lot, so adjust the staff on duty until they match before trusting the scenario.'
                    : ' Close enough to use the scenario as a guide.'}
                </p>
              ) : (
                <p className="mt-2 text-xs text-gray-500">
                  {ids.wait
                    ? `${metrics.find((m) => m.id === ids.wait)?.name ?? 'The wait metric'} has no readings in the same hours, so the model can’t be checked against real waits yet.`
                    : 'Choose an observed wait metric to check the model against reality.'}
                </p>
              )}
            </>
          )}
      </div>
    </section>
  );
}
