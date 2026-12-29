// Import time-stamped readings from a CSV: preview what will happen, then add
// the readings. Readings attach to metrics with the same name; re-uploading
// the same file adds nothing twice (see ss_import_readings).
import { useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { parseReadings, templateCsv, type ParsedReadings } from '../../../lib/readingsCsv';

interface Summary {
  readings_in_file: number;
  readings_added: number;
  readings_skipped: number;
  readings_future?: number;
  metrics_matched: number;
  metrics_created: number;
  first_at: string | null;
  last_at: string | null;
  metrics: Array<{ name: string; is_new: boolean; in_file: number; new_readings: number; last_at: string | null }>;
}

const CHUNK = 5000;

function mergeSummaries(parts: Summary[]): Summary {
  const byName = new Map<string, Summary['metrics'][number]>();
  for (const p of parts) {
    for (const m of p.metrics) {
      const key = m.name.toLowerCase();
      const cur = byName.get(key);
      byName.set(key, cur
        ? { ...cur, is_new: cur.is_new, in_file: cur.in_file + m.in_file, new_readings: cur.new_readings + m.new_readings, last_at: [cur.last_at, m.last_at].filter(Boolean).sort().pop() ?? null }
        : { ...m });
    }
  }
  const dates = parts.flatMap((p) => [p.first_at, p.last_at]).filter(Boolean).sort() as string[];
  const metrics = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    readings_in_file: parts.reduce((s, p) => s + p.readings_in_file, 0),
    readings_added: parts.reduce((s, p) => s + p.readings_added, 0),
    readings_skipped: parts.reduce((s, p) => s + p.readings_skipped, 0),
    readings_future: parts.reduce((s, p) => s + (p.readings_future ?? 0), 0),
    metrics_matched: metrics.filter((m) => !m.is_new).length,
    metrics_created: metrics.filter((m) => m.is_new).length,
    first_at: dates[0] ?? null,
    last_at: dates[dates.length - 1] ?? null,
    metrics,
  };
}

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function ImportReadingsModal({
  organizationId,
  metricNames,
  onClose,
  onImported,
}: {
  organizationId: string;
  metricNames: string[];
  onClose: () => void;
  onImported: (summary: Summary) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [order, setOrder] = useState<'mdy' | 'dmy' | undefined>(undefined);
  const [preview, setPreview] = useState<Summary | null>(null);
  const [result, setResult] = useState<Summary | null>(null);
  const [busy, setBusy] = useState<'reading' | 'preview' | 'import' | null>(null);
  const [error, setError] = useState('');

  const parsed: ParsedReadings | { error: string } | null = useMemo(() => (text ? parseReadings(text, order) : null), [text, order]);
  const ok = parsed && !('error' in parsed) ? parsed : null;

  // Show existing metric names as they are stored, not as typed in the file.
  const displayName = useMemo(() => {
    const byKey = new Map(metricNames.map((n) => [n.trim().toLowerCase(), n]));
    return (n: string) => byKey.get(n.trim().toLowerCase()) ?? n;
  }, [metricNames]);

  const run = async (dryRun: boolean): Promise<Summary | null> => {
    if (!ok) return null;
    const parts: Summary[] = [];
    for (let i = 0; i < ok.rows.length; i += CHUNK) {
      const { data, error: rpcError } = await supabase.rpc('ss_import_readings', {
        p_org: organizationId,
        p_rows: ok.rows.slice(i, i + CHUNK),
        p_source: `csv-import:${fileName}`.slice(0, 120),
        p_dry_run: dryRun,
      });
      if (rpcError || !data || !Array.isArray(data.metrics)) {
        if (!dryRun && parts.length) onImported(mergeSummaries(parts));
        setError(
          !dryRun && parts.length
            ? 'Import stopped after saving ' + mergeSummaries(parts).readings_added + ' readings. Preview again to check the remaining rows.'
            : rpcError?.code === '42501'
            ? 'Your role cannot add readings to this workspace. Ask an admin or process owner.'
            : /read.?only|subscription/i.test(rpcError?.message ?? '')
              ? 'This workspace is read-only until its subscription is active.'
              : `Import stopped: ${rpcError?.message ?? 'Invalid server response'}`,
        );
        setPreview(null);
        return null;
      }
      parts.push(data as Summary);
    }
    return mergeSummaries(parts);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setPreview(null);
    setResult(null);
    setOrder(undefined);
    setText('');
    setFileName(file.name);
    if (fileRef.current) fileRef.current.value = '';
    if (file.size > 15 * 1024 * 1024) {
      setError('That file is over 15 MB. Split it into smaller files.');
      return;
    }
    setBusy('reading');
    try {
      const contents = await file.text();
      if (!contents.trim()) setError('This CSV is empty.');
      setText(contents);
    } catch {
      setError('Could not read this file. Select a locally available CSV.');
    } finally { setBusy(null); }
  };

  const submit = async (dryRun: boolean) => {
    if (busy || !ok || ok.dateOrderAssumed || (!dryRun && !preview)) return;
    setBusy(dryRun ? 'preview' : 'import');
    setError('');
    try {
      const summary = await run(dryRun);
      if (dryRun) setPreview(summary);
      else if (summary) {
        setResult(summary);
        onImported(summary);
      }
    } catch {
      setPreview(null);
      setError(dryRun ? 'Preview failed. Try again.' : 'Import interrupted. Preview again to check which readings were saved.');
    } finally { setBusy(null); }
  };

  const downloadTemplate = () => {
    const blob = new Blob([templateCsv(metricNames)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sigmasense-readings-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const shown = result ?? preview;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="import-readings-title">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h2 id="import-readings-title" className="text-lg font-bold text-gray-900">Import readings</h2>
            <p className="text-sm text-gray-500">Add dated values to your metrics from a CSV file.</p>
          </div>
          <button disabled={!!busy} onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100">
            <i className="ri-close-line text-xl"></i>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {!result && (
            <>
              <div className="grid gap-3 rounded-xl bg-gray-50 p-4 text-sm text-gray-700 md:grid-cols-2">
                <div>
                  <p className="font-semibold text-gray-900">One column per metric</p>
                  <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-600">Date,ED Wait Time,LWBS Rate{'\n'}2026-12-01,42,3.1{'\n'}2026-12-02,38,2.7</pre>
                </div>
                <div>
                  <p className="font-semibold text-gray-900">Or one row per reading</p>
                  <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-600">Date,Metric,Value,Unit{'\n'}2026-12-01,ED Wait Time,42,min{'\n'}2026-12-01,LWBS Rate,3.1,%</pre>
                </div>
                <p className="text-xs text-gray-500 md:col-span-2">
                  Names that match an existing metric add to its history; new names become new metrics. Readings already saved for the same time are skipped, so uploading the same file twice is safe.{' '}
                  <button onClick={downloadTemplate} className="font-semibold text-teal-700 hover:underline">Download a template with your metric names</button>
                </p>
              </div>

              <div>
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
                <button
                  disabled={!!busy} onClick={() => fileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 px-4 py-6 text-sm font-medium text-gray-700 hover:border-teal-400 hover:bg-teal-50/40"
                >
                  <i className="ri-upload-2-line text-lg"></i>
                  {fileName ? `${fileName} · choose another file` : 'Choose a CSV file'}
                </button>
              </div>
            </>
          )}

          {parsed && 'error' in parsed && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{parsed.error}</p>}

          {ok && !result && (
            <div className="space-y-3 text-sm">
              <p className="text-gray-700">
                Read <strong>{ok.rows.length.toLocaleString()}</strong> reading{ok.rows.length === 1 ? '' : 's'} for <strong>{ok.metricColumns.length}</strong> metric{ok.metricColumns.length === 1 ? '' : 's'}{' '}
                ({ok.layout === 'wide' ? 'one column per metric' : 'one row per reading'}), dates from the “{ok.dateColumn}” column.
              </p>
              {ok.dateOrder !== 'iso' && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                  <span>{ok.dateOrderAssumed ? 'Choose the date order to enable preview.' : 'Date order selected.'} Format</span>
                  {(['mdy', 'dmy'] as const).map((o) => (
                    <button
                      key={o} disabled={!!busy}
                      onClick={() => { setOrder(o); setPreview(null); }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${!ok.dateOrderAssumed && ok.dateOrder === o ? 'bg-amber-600 text-white' : 'bg-white text-amber-800 ring-1 ring-amber-300'}`}
                    >
                      {o === 'mdy' ? 'month/day' : 'day/month'}
                    </button>
                  ))}
                </div>
              )}
              {ok.warnings.map((w) => <p key={w} className="text-amber-800">{w}</p>)}
              {ok.rows.length === 0 && <p className="text-rose-700">No readings could be read from this file.</p>}
            </div>
          )}

          {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

          {shown && (
            <div className="space-y-3">
              {result ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                  Added <strong>{result.readings_added.toLocaleString()}</strong> reading{result.readings_added === 1 ? '' : 's'}
                  {result.metrics_created > 0 ? <> and created <strong>{result.metrics_created}</strong> new metric{result.metrics_created === 1 ? '' : 's'}</> : null}.
                  {result.readings_skipped > 0 ? ` ${result.readings_skipped.toLocaleString()} were already saved and skipped.` : ''}
                  {' '}Alerts, CPI checks and summaries use these from their next run.
                </p>
              ) : (
                <p className="text-sm text-gray-700">
                  Will add <strong>{shown.readings_added.toLocaleString()}</strong> reading{shown.readings_added === 1 ? '' : 's'} from {fmtDate(shown.first_at)} to {fmtDate(shown.last_at)}
                  {shown.readings_skipped > 0 ? `, skipping ${shown.readings_skipped.toLocaleString()} already saved` : ''}
                  {shown.metrics_created > 0 ? `, and create ${shown.metrics_created} new metric${shown.metrics_created === 1 ? '' : 's'}` : ''}.
                </p>
              )}
              {(shown.readings_future ?? 0) > 0 && (
                <p className="text-sm text-amber-800">{shown.readings_future} reading{shown.readings_future === 1 ? ' is' : 's are'} dated more than an hour in the future and {shown.readings_future === 1 ? 'is' : 'are'} left out.</p>
              )}
              <div className="overflow-hidden rounded-xl border border-gray-200">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                    <tr><th className="px-3 py-2">Metric</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">New readings</th><th className="px-3 py-2 text-right">Latest</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {shown.metrics.map((m) => (
                      <tr key={m.name}>
                        <td className="px-3 py-2 font-medium text-gray-900">{displayName(m.name)}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${m.is_new ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}`}>
                            {m.is_new ? 'New metric' : 'Existing'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.new_readings.toLocaleString()}{m.in_file !== m.new_readings ? <span className="text-gray-400"> of {m.in_file.toLocaleString()}</span> : null}</td>
                        <td className="px-3 py-2 text-right text-gray-600">{fmtDate(m.last_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
          {result ? (
            <button disabled={!!busy} onClick={onClose} className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">Done</button>
          ) : (
            <>
              <button disabled={!!busy} onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100">Cancel</button>
              {!preview ? (
                <button
                  onClick={() => submit(true)}
                  disabled={!ok || ok.dateOrderAssumed || ok.rows.length === 0 || busy !== null}
                  className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy === 'preview' ? 'Checking…' : 'Preview'}
                </button>
              ) : (
                <button
                  onClick={() => submit(false)}
                  disabled={busy !== null || preview.readings_added === 0}
                  className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy === 'import' ? 'Importing…' : preview.readings_added === 0 ? 'Nothing new to add' : `Import ${preview.readings_added.toLocaleString()} reading${preview.readings_added === 1 ? '' : 's'}`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
