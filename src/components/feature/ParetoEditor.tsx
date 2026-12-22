import { useEffect, useMemo, useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import ResponsiveContainer from '../common/ChartContainer';
import { supabase } from '../../lib/supabase';
import { countColumn, pareto } from '../../services/sixSigma';

export interface ParetoCause { cause: string; frequency: number; cost?: number | null; percentage?: number }

interface Props {
  organizationId: string | null;
  initial: ParetoCause[];
  onSave: (causes: ParetoCause[]) => Promise<void> | void;
}

type Source = { id: string; name: string; file_data: Array<Record<string, unknown>> | null };

/** Edit Pareto causes (or count them from a dataset column) and chart them. */
export default function ParetoEditor({ organizationId, initial, onSave }: Props) {
  const [rows, setRows] = useState<ParetoCause[]>(initial.length ? initial.map((r) => ({ ...r })) : [{ cause: '', frequency: 0 }]);
  const [saving, setSaving] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [column, setColumn] = useState('');

  useEffect(() => {
    if (!organizationId) return;
    supabase
      .from('data_sources')
      .select('id, name, file_data')
      .eq('organization_id', organizationId)
      .not('file_data', 'is', null)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setSources(((data as Source[]) || []).filter((s) => Array.isArray(s.file_data) && s.file_data.length > 0)));
  }, [organizationId]);

  const source = sources.find((s) => s.id === sourceId);
  const columns = source?.file_data?.[0] ? Object.keys(source.file_data[0]) : [];

  const chart = useMemo(() => pareto(rows.map((r) => ({ category: r.cause, count: Number(r.frequency) || 0 }))), [rows]);
  const costByCause = new Map(rows.map((r) => [r.cause.trim(), r.cost ?? null]));

  const update = (i: number, patch: Partial<ParetoCause>) => setRows((prev) => prev.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const countFromColumn = () => {
    if (!source?.file_data || !column) return;
    const counts = countColumn(source.file_data, column).sort((a, b) => b.count - a.count).slice(0, 25);
    setRows(counts.map((c) => ({ cause: c.category, frequency: c.count })));
  };

  const save = async () => {
    setSaving(true);
    try {
      const sorted = chart.map((c) => ({
        cause: c.category,
        frequency: c.count,
        cost: costByCause.get(c.category) ?? null,
        percentage: Number(c.cumulativePercent.toFixed(1)),
      }));
      await onSave(sorted);
    } finally {
      setSaving(false);
    }
  };

  const vital = chart.filter((c) => c.vitalFew);
  const total = chart.reduce((s, c) => s + c.count, 0);

  return (
    <div className="space-y-5">
      {sources.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-sm font-medium text-gray-900 mb-2">Count causes from a dataset</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={sourceId} onChange={(e) => { setSourceId(e.target.value); setColumn(''); }} className="px-3 py-2 border border-gray-300 rounded-lg text-sm" aria-label="Dataset">
              <option value="">Choose a dataset…</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={column} onChange={(e) => setColumn(e.target.value)} disabled={!source} className="px-3 py-2 border border-gray-300 rounded-lg text-sm disabled:opacity-50" aria-label="Column">
              <option value="">Category column…</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" onClick={countFromColumn} disabled={!column} className="px-3 py-2 bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer">
              Count values
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-200">
              <th className="py-2 pr-2 font-medium">Cause</th>
              <th className="py-2 px-2 font-medium w-28">Count</th>
              <th className="py-2 px-2 font-medium w-32">Cost (optional)</th>
              <th className="py-2 pl-2 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-gray-100 last:border-0">
                <td className="py-1.5 pr-2"><input value={r.cause} onChange={(e) => update(i, { cause: e.target.value })} placeholder="e.g. Missing paperwork" aria-label={`Cause ${i + 1}`} className="w-full px-2 py-1.5 border border-gray-200 rounded-md" /></td>
                <td className="py-1.5 px-2"><input type="number" min={0} value={r.frequency} onChange={(e) => update(i, { frequency: Number(e.target.value) })} aria-label={`Count for cause ${i + 1}`} className="w-full px-2 py-1.5 border border-gray-200 rounded-md" /></td>
                <td className="py-1.5 px-2"><input type="number" min={0} value={r.cost ?? ''} onChange={(e) => update(i, { cost: e.target.value === '' ? null : Number(e.target.value) })} aria-label={`Cost for cause ${i + 1}`} className="w-full px-2 py-1.5 border border-gray-200 rounded-md" /></td>
                <td className="py-1.5 pl-2 text-right">
                  <button type="button" onClick={() => setRows((prev) => prev.filter((_, k) => k !== i))} aria-label={`Remove cause ${i + 1}`} className="w-8 h-8 grid place-items-center rounded-md text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer">
                    <i className="ri-close-line" aria-hidden="true"></i>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button type="button" onClick={() => setRows((prev) => [...prev, { cause: '', frequency: 0 }])} className="px-3 py-2 bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 text-sm font-semibold rounded-lg cursor-pointer">
            Add cause
          </button>
          <button type="button" onClick={save} disabled={saving || !chart.length} className="px-4 py-2 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer">
            {saving ? 'Saving…' : 'Save Pareto'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <ResponsiveContainer width="100%" height={300} emptyMessage="Enter counts to draw the Pareto chart">
          <ComposedChart data={chart.map((c) => ({ ...c, cumulative: Number(c.cumulativePercent.toFixed(1)) }))} margin={{ top: 10, right: 10, bottom: 40, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" />
            <XAxis dataKey="category" tick={{ fontSize: 11 }} angle={-30} textAnchor="end" interval={0} height={60} />
            <YAxis yAxisId="count" tick={{ fontSize: 11 }} allowDecimals={false} />
            <YAxis yAxisId="pct" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
            <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            <ReferenceLine yAxisId="pct" y={80} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: '80%', position: 'insideTopRight', fill: '#64748b', fontSize: 11 }} />
            <Bar yAxisId="count" dataKey="count" name="Count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {chart.map((c) => <Cell key={c.category} fill={c.vitalFew ? '#0e7490' : '#a5d8e3'} />)}
            </Bar>
            <Line yAxisId="pct" dataKey="cumulative" name="Cumulative %" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
        {chart.length > 0 && (
          <p className="text-sm text-gray-700 mt-2">
            {vital.length} of {chart.length} cause{chart.length === 1 ? '' : 's'} ({vital.map((v) => v.category).join(', ')}) account for{' '}
            {vital[vital.length - 1]?.cumulativePercent.toFixed(0)}% of {total} recorded occurrence{total === 1 ? '' : 's'}.
          </p>
        )}
      </div>
    </div>
  );
}
