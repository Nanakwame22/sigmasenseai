// One step from a data source to metrics: pick the date column and the
// measures you want, name them, and SigmaSense creates the metrics plus one
// pipeline that fills all of them (on a schedule for live sources), then
// loads the data straight away. No ETL screen needed.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { suggestColumns, type ColumnSuggestion } from '../../../lib/metricsFromSource';
import { syncSource } from '../../../services/sourceFetch';

interface SourceRef { id: string; name: string; type: string; organization_id?: string }
interface Pick { on: boolean; name: string; unit: string }

const SCHEDULES = [
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
];

export default function CreateMetricsFromSource({ source, organizationId, userId, onClose, onDone }: {
  source: SourceRef; organizationId: string; userId: string; onClose: () => void; onDone: () => void;
}) {
  const live = source.type === 'api';
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [timestampField, setTimestampField] = useState('');
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [schedule, setSchedule] = useState('daily');
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  // Read a preview of the source: live sources are fetched fresh on the server.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let preview: Record<string, unknown>[];
        if (live) {
          preview = (await syncSource(source.id)).preview;
        } else {
          const { data, error } = await supabase.from('data_sources').select('file_data').eq('id', source.id).single();
          if (error) throw error;
          preview = Array.isArray(data?.file_data) ? (data.file_data as Record<string, unknown>[]).slice(0, 200) : [];
        }
        if (!alive) return;
        if (!preview.length) { setLoadError('This source has no rows to read yet.'); return; }
        setRows(preview);
        const s = suggestColumns(preview);
        setTimestampField(s.timestampField ?? '');
        setPicks(Object.fromEntries(s.columns.map((c) => [c.field, { on: s.valueFields.includes(c.field), name: c.name, unit: c.unit }])));
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'Could not read the source.');
      }
    })();
    return () => { alive = false; };
  }, [source.id, live]);

  const columns: ColumnSuggestion[] = useMemo(() => (rows ? suggestColumns(rows).columns : []), [rows]);
  const chosen = columns.filter((c) => c.field !== timestampField && picks[c.field]?.on);
  const nameProblem = chosen.find((c) => !picks[c.field].name.trim());

  const create = async () => {
    if (!chosen.length || nameProblem) return;
    setBusy('Creating metrics…');
    try {
      // Reuse a metric that already has the chosen name, so running this twice doesn't duplicate.
      const names = chosen.map((c) => picks[c.field].name.trim());
      const { data: existing } = await supabase.from('metrics').select('id, name').eq('organization_id', organizationId).in('name', names);
      const idByName = new Map((existing ?? []).map((m) => [m.name as string, m.id as string]));
      const toCreate = chosen.filter((c) => !idByName.has(picks[c.field].name.trim())).map((c) => ({
        organization_id: organizationId, name: picks[c.field].name.trim(), unit: picks[c.field].unit.trim() || null,
        data_source_id: source.id, description: `From ${source.name} (column ${c.field}).`,
      }));
      if (toCreate.length) {
        const { data: created, error } = await supabase.from('metrics').insert(toCreate).select('id, name');
        if (error) throw error;
        for (const m of created ?? []) idByName.set(m.name as string, m.id as string);
      }

      setBusy('Setting up the pipeline…');
      const fieldMappings = [
        ...(timestampField ? [{ sourceField: timestampField, destinationType: 'timestamp' }] : []),
        ...chosen.map((c) => ({ sourceField: c.field, destinationType: 'value', targetMetricId: idByName.get(picks[c.field].name.trim()) })),
      ];
      const { data: pipeline, error: pErr } = await supabase.from('etl_pipelines').insert({
        organization_id: organizationId, name: `${source.name} → ${chosen.length} metric${chosen.length === 1 ? '' : 's'}`,
        description: `Fills ${names.join(', ')}.`, source_id: source.id, destination_type: 'metrics',
        status: 'active', schedule: live ? schedule : 'manual',
        transformation_rules: { operations: [], field_mappings: fieldMappings }, created_by: userId,
      }).select('id').single();
      if (pErr) throw pErr;

      setBusy('Loading the data…');
      let offset = 0, runId: string | null = null, more = true, message = '';
      while (more) {
        const res = await supabase.functions.invoke('run-etl-pipeline', {
          body: { pipelineId: pipeline.id, existingRunId: runId, batchOffset: offset, batchSize: 1000 },
        });
        if (res.error) throw res.error;
        const data = res.data as { runId?: string; has_more?: boolean; next_batch_offset?: number; message?: string } | null;
        runId = data?.runId ?? runId;
        more = Boolean(data?.has_more);
        offset = data?.next_batch_offset ?? 0;
        message = data?.message ?? '';
      }
      setResult(`${chosen.length} metric${chosen.length === 1 ? '' : 's'} ready.${live ? ` They update ${SCHEDULES.find((s) => s.value === schedule)?.label.toLowerCase()}.` : ''} ${message}`.trim());
      onDone();
    } catch (e) {
      setResult(null);
      setLoadError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const set = (field: string, patch: Partial<Pick>) => setPicks((p) => ({ ...p, [field]: { ...p[field], ...patch } }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="cms-title">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="cms-title" className="text-xl font-bold text-gray-900">Create metrics from {source.name}</h3>
            <p className="mt-1 text-sm text-gray-600">Tick the columns you want as metrics and give them clear names. SigmaSense creates the metrics and keeps them filled{live ? ' on a schedule' : ''}.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-gray-100">
            <i aria-hidden="true" className="ri-close-line text-xl text-gray-600" />
          </button>
        </div>

        {loadError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{loadError}</p>}
        {!rows && !loadError && <p className="mt-6 text-sm text-gray-500">Reading the source…</p>}

        {result ? (
          <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
            <p className="font-semibold">Done</p>
            <p className="mt-1">{result}</p>
            <button type="button" onClick={onClose} className="mt-3 min-h-[40px] rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Close</button>
          </div>
        ) : rows && (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-gray-700">
                Date / time column
                <select value={timestampField} onChange={(e) => setTimestampField(e.target.value)}
                  className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
                  <option value="">None (use the time of each load)</option>
                  {columns.map((c) => <option key={c.field} value={c.field}>{c.field}{c.sample[0] ? ` (e.g. ${c.sample[0].slice(0, 20)})` : ''}</option>)}
                </select>
              </label>
              {live && (
                <label className="text-xs font-medium text-gray-700">
                  Check for new data
                  <select value={schedule} onChange={(e) => setSchedule(e.target.value)}
                    className="mt-1 block min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900">
                    {SCHEDULES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </label>
              )}
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                    <th className="py-2 pr-2 font-medium"><span className="sr-only">Use</span></th>
                    <th className="py-2 pr-3 font-medium">Column</th>
                    <th className="py-2 pr-3 font-medium">Metric name</th>
                    <th className="py-2 pr-3 font-medium">Unit</th>
                    <th className="py-2 font-medium">Example values</th>
                  </tr>
                </thead>
                <tbody>
                  {columns.filter((c) => c.field !== timestampField).map((c) => {
                    const p = picks[c.field];
                    const numeric = c.numericShare >= 0.8;
                    return (
                      <tr key={c.field} className="border-b border-gray-100 align-top">
                        <td className="py-2 pr-2">
                          <input type="checkbox" checked={!!p?.on} disabled={!numeric} onChange={(e) => set(c.field, { on: e.target.checked })}
                            aria-label={`Create a metric from ${c.field}`} className="mt-2 h-4 w-4 rounded border-gray-300" />
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-gray-700 [overflow-wrap:anywhere]">{c.field}{!numeric && <span className="block font-sans text-gray-400">not numeric</span>}</td>
                        <td className="py-2 pr-3">
                          <input value={p?.name ?? ''} disabled={!p?.on} onChange={(e) => set(c.field, { name: e.target.value })} aria-label={`Metric name for ${c.field}`}
                            className="block min-h-[36px] w-full min-w-[12rem] rounded-lg border border-gray-300 px-2 text-sm text-gray-900 disabled:bg-gray-50 disabled:text-gray-400" />
                        </td>
                        <td className="py-2 pr-3">
                          <input value={p?.unit ?? ''} disabled={!p?.on} onChange={(e) => set(c.field, { unit: e.target.value })} aria-label={`Unit for ${c.field}`}
                            className="block min-h-[36px] w-24 rounded-lg border border-gray-300 px-2 text-sm text-gray-900 disabled:bg-gray-50 disabled:text-gray-400" />
                        </td>
                        <td className="py-2 text-xs text-gray-500">{c.sample.slice(0, 3).join(', ')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={create} disabled={!chosen.length || !!nameProblem || busy !== null}
                className="min-h-[40px] rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50">
                {busy ?? `Create ${chosen.length || ''} metric${chosen.length === 1 ? '' : 's'} and load data`}
              </button>
              <span className="text-xs text-gray-500">
                {nameProblem ? `Give ${nameProblem.field} a name.` : !timestampField ? 'Without a date column each load is stamped with the time it ran.' : `${rows.length} rows previewed.`}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
