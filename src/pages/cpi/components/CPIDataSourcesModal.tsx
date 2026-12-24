import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { CPI_INPUTS_CHANGED } from '../../../hooks/useCPIData';
import { useDataFreshness, timeAgo } from '../../../hooks/useDataFreshness';
import { CPI_INPUTS, type CPIInputDef, type CPIInputKey } from '../../../lib/cpiInputs';

interface OrgMetric {
  id: string;
  name: string;
  unit: string | null;
  tags: string[] | null;
}

interface Choice {
  metricId: string;
  scale: number;
}

interface Props {
  onClose: () => void;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Best first guess at the unit a metric is reported in, from its name and unit. */
function guessScale(def: CPIInputDef, metric: OrgMetric | undefined): number {
  if (!metric || def.units.length < 2) return 1;
  const text = `${metric.name} ${metric.unit ?? ''}`.toLowerCase();
  const pick = (label: string) => def.units.find(u => u.label.toLowerCase().startsWith(label))?.scale;
  if (/%|percent|pct/.test(text)) return pick('percent') ?? 1;
  if (/\bmin|minute/.test(text)) return pick('minutes') ?? 1;
  if (/\bhour|\bhrs?\b/.test(text)) return pick('hours') ?? 1;
  if (/\bday/.test(text)) return pick('days') ?? 1;
  return 1;
}

export default function CPIDataSourcesModal({ onClose }: Props) {
  const { organizationId } = useAuth();
  const { freshness } = useDataFreshness();
  const [metrics, setMetrics] = useState<OrgMetric[]>([]);
  const [saved, setSaved] = useState<Partial<Record<CPIInputKey, Choice>>>({});
  const [choices, setChoices] = useState<Partial<Record<CPIInputKey, Choice>>>({});
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    (async () => {
      const [metricRes, mappingRes, roleRes] = await Promise.all([
        supabase.from('metrics').select('id, name, unit, tags').eq('organization_id', organizationId).order('name'),
        supabase.from('cpi_input_mappings').select('input_key, metric_id, scale').eq('organization_id', organizationId),
        supabase.rpc('ss_can_manage_integrations', { target_org: organizationId }),
      ]);
      if (cancelled) return;
      if (metricRes.error || mappingRes.error) {
        setError('Could not load your metrics. Try again in a moment.');
        setLoading(false);
        return;
      }
      // CPI's own output metrics (tagged cpi-bridge) can't be inputs.
      const own = ((metricRes.data as OrgMetric[]) ?? []).filter(m => !(m.tags ?? []).includes('cpi-bridge'));
      const mapped: Partial<Record<CPIInputKey, Choice>> = {};
      for (const row of (mappingRes.data ?? []) as Array<{ input_key: CPIInputKey; metric_id: string; scale: number }>) {
        mapped[row.input_key] = { metricId: row.metric_id, scale: Number(row.scale) || 1 };
      }
      const initial: Partial<Record<CPIInputKey, Choice>> = {};
      for (const def of CPI_INPUTS) {
        const byName = own.find(m => norm(m.name) === norm(def.key));
        initial[def.key] = mapped[def.key] ?? (byName ? { metricId: byName.id, scale: 1 } : { metricId: '', scale: 1 });
      }
      setMetrics(own);
      setSaved(mapped);
      setChoices(initial);
      setCanManage(roleRes.data === true);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [organizationId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const metricById = useMemo(() => new Map(metrics.map(m => [m.id, m])), [metrics]);
  const nameMatch = (key: CPIInputKey) => metrics.find(m => norm(m.name) === norm(key));

  /** Rows that need writing: a change from the saved mapping, ignoring a
   *  standard-name match kept as is (that needs no mapping). */
  const changes = useMemo(() => {
    const out: Array<{ key: CPIInputKey; choice: Choice | null }> = [];
    for (const def of CPI_INPUTS) {
      const c = choices[def.key];
      const s = saved[def.key];
      if (!c) continue;
      if (!c.metricId) {
        if (s) out.push({ key: def.key, choice: null });
        continue;
      }
      const isPlainNameMatch = !s && nameMatch(def.key)?.id === c.metricId && c.scale === 1;
      if (isPlainNameMatch) continue;
      if (!s || s.metricId !== c.metricId || s.scale !== c.scale) out.push({ key: def.key, choice: c });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, saved, metrics]);

  const connectedCount = CPI_INPUTS.filter(d => choices[d.key]?.metricId).length;

  const setMetric = (def: CPIInputDef, metricId: string) => {
    setChoices(prev => ({ ...prev, [def.key]: { metricId, scale: guessScale(def, metricById.get(metricId)) } }));
  };
  const setScale = (def: CPIInputDef, scale: number) => {
    setChoices(prev => ({ ...prev, [def.key]: { metricId: prev[def.key]?.metricId ?? '', scale } }));
  };

  const save = async () => {
    if (!organizationId || !changes.length) return;
    setSaving(true);
    setError(null);
    const toDelete = changes.filter(c => !c.choice).map(c => c.key);
    const toUpsert = changes.filter(c => c.choice).map(c => ({
      organization_id: organizationId,
      input_key: c.key,
      metric_id: c.choice!.metricId,
      scale: c.choice!.scale,
    }));
    const results = await Promise.all([
      toUpsert.length
        ? supabase.from('cpi_input_mappings').upsert(toUpsert, { onConflict: 'organization_id,input_key' })
        : Promise.resolve({ error: null }),
      toDelete.length
        ? supabase.from('cpi_input_mappings').delete().eq('organization_id', organizationId).in('input_key', toDelete)
        : Promise.resolve({ error: null }),
    ]);
    setSaving(false);
    if (results.some(r => r.error)) {
      setError('Could not save. Only admins and managers can change CPI data sources.');
      return;
    }
    window.dispatchEvent(new Event(CPI_INPUTS_CHANGED));
    onClose();
  };

  const lastReading = (metricId: string) => freshness?.metrics?.[metricId];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/40 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cpi-sources-title"
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-white rounded-premium border border-border shadow-elevation-3"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-border">
          <div>
            <h2 id="cpi-sources-title" className="text-base font-bold text-brand-900">CPI data sources</h2>
            <p className="text-sm text-brand-500 mt-1">
              Choose which of your metrics feeds each input. Domain scores are calculated only from your own readings.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-premium text-brand-400 hover:bg-brand-50 hover:text-brand-700 cursor-pointer"
            aria-label="Close"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-16 bg-background rounded-premium animate-pulse"></div>
              ))}
            </div>
          ) : (
            <>
              <p className="text-sm text-brand-600 mb-3">
                <span className="font-semibold text-brand-900">{connectedCount} of {CPI_INPUTS.length}</span> inputs connected
              </p>
              <ul className="divide-y divide-border">
                {CPI_INPUTS.map(def => {
                  const choice = choices[def.key] ?? { metricId: '', scale: 1 };
                  const selected = choice.metricId ? metricById.get(choice.metricId) : undefined;
                  const reading = choice.metricId ? lastReading(choice.metricId) : undefined;
                  const auto = nameMatch(def.key);
                  const selectId = `cpi-input-${def.key.replace(/\s+/g, '-').toLowerCase()}`;
                  return (
                    <li key={def.key} className="py-4 grid grid-cols-1 md:grid-cols-[1fr_minmax(0,18rem)] gap-3 md:gap-6">
                      <div className="min-w-0">
                        <label htmlFor={selectId} className="text-sm font-semibold text-brand-900">{def.key}</label>
                        <p className="text-sm text-brand-500 mt-0.5">{def.description}</p>
                        <p className="text-xs text-brand-400 mt-1">Feeds: {def.domains.join(', ')}</p>
                        {selected && (
                          <p className={`text-xs mt-1.5 flex items-center gap-1 ${reading?.is_stale ? 'text-amber-700' : reading ? 'text-emerald-700' : 'text-brand-500'}`}>
                            <i className={reading?.is_stale ? 'ri-time-line' : reading ? 'ri-checkbox-circle-line' : 'ri-information-line'} aria-hidden="true"></i>
                            {reading
                              ? `Last reading ${timeAgo(reading.last_at)}${reading.is_stale ? ' (overdue)' : ''}`
                              : 'No readings yet'}
                          </p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <select
                          id={selectId}
                          value={choice.metricId}
                          disabled={!canManage}
                          onChange={e => setMetric(def, e.target.value)}
                          className="w-full text-sm border border-border rounded-premium px-3 py-2 bg-white text-brand-900 disabled:bg-background disabled:text-brand-500 focus:outline-none focus:ring-2 focus:ring-ai-500"
                        >
                          <option value="">Not connected</option>
                          {metrics.map(m => (
                            <option key={m.id} value={m.id}>
                              {m.name}{m.unit ? ` (${m.unit})` : ''}{auto?.id === m.id ? ' · standard name' : ''}
                            </option>
                          ))}
                        </select>
                        {choice.metricId && def.units.length > 1 && (
                          <label className="flex items-center gap-2 text-xs text-brand-600">
                            <span className="whitespace-nowrap">Reported in</span>
                            <select
                              value={String(choice.scale)}
                              disabled={!canManage}
                              onChange={e => setScale(def, Number(e.target.value))}
                              className="flex-1 text-xs border border-border rounded-premium px-2 py-1.5 bg-white text-brand-900 disabled:bg-background focus:outline-none focus:ring-2 focus:ring-ai-500"
                            >
                              {def.units.map(u => (
                                <option key={u.label} value={String(u.scale)}>{u.label}</option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {metrics.length === 0 && (
                <p className="text-sm text-brand-500 mt-2">
                  This workspace has no metrics yet. Import data or connect a source on the Data Integration page first.
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-t border-border">
          <p className="text-xs text-brand-500" role={error ? 'alert' : undefined}>
            {error ? <span className="text-rose-600">{error}</span>
              : canManage ? 'A metric with an input’s standard name is used automatically.'
              : 'Only admins and managers can change these.'}
          </p>
          <div className="flex gap-2 justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-brand-700 border border-border rounded-premium hover:bg-brand-50 cursor-pointer"
            >
              {canManage ? 'Cancel' : 'Close'}
            </button>
            {canManage && (
              <button
                onClick={save}
                disabled={saving || changes.length === 0}
                className="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-ai-500 to-ai-600 rounded-premium hover:from-ai-600 hover:to-ai-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
