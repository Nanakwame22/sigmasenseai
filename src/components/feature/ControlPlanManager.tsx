import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ConfirmDialog } from '../common/ConfirmDialog';

export interface ControlPlanItem {
  id: string;
  metric_id: string | null;
  variable: string;
  measurement_frequency: string | null;
  owner: string | null;
  lower_limit: number | null;
  upper_limit: number | null;
  reaction_plan: string | null;
  audit_frequency: string | null;
  /** Set when the sustain agent created the item for a DMAIC project. */
  project_id?: string | null;
  monitor_until?: string | null;
}

interface MetricRef { id: string; name: string; unit?: string }

interface Props {
  organizationId: string | null;
  metrics: MetricRef[];
  /** Limits computed from the selected metric's data, offered when adding it. */
  suggested?: { metricId: string; lcl: number; ucl: number } | null;
}

type Draft = Omit<ControlPlanItem, 'id' | 'lower_limit' | 'upper_limit'> & { lower_limit: string; upper_limit: string };

const EMPTY: Draft = {
  metric_id: null, variable: '', measurement_frequency: '', owner: '',
  lower_limit: '', upper_limit: '', reaction_plan: '', audit_frequency: '',
};

const FREQUENCIES = ['Real-time', 'Hourly', 'Per shift', 'Daily', 'Weekly', 'Monthly', 'Quarterly'];
const round = (v: number) => String(Number(v.toPrecision(4)));

/** The organization's control plan: what is monitored, by whom, and how to react. */
export default function ControlPlanManager({ organizationId, metrics, suggested }: Props) {
  const [items, setItems] = useState<ControlPlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ControlPlanItem | null>(null);
  const [projectNames, setProjectNames] = useState<Map<string, string>>(new Map());

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data, error: e } = await supabase
      .from('control_plan_items')
      .select('id, metric_id, variable, measurement_frequency, owner, lower_limit, upper_limit, reaction_plan, audit_frequency, project_id, monitor_until')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true });
    if (e) setError(e.message);
    const rows = (data as ControlPlanItem[]) || [];
    setItems(rows);
    const projectIds = [...new Set(rows.map((r) => r.project_id).filter((x): x is string => !!x))];
    if (projectIds.length) {
      const { data: ps } = await supabase.from('dmaic_projects').select('id, name').in('id', projectIds);
      setProjectNames(new Map((ps ?? []).map((p) => [p.id as string, p.name as string])));
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [organizationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const metricName = (id: string | null) => metrics.find((m) => m.id === id)?.name;
  const metricUnit = (id: string | null) => metrics.find((m) => m.id === id)?.unit || '';

  const startAdd = () => {
    const m = suggested ? metrics.find((x) => x.id === suggested.metricId) : undefined;
    setDraft(m && suggested
      ? { ...EMPTY, metric_id: m.id, variable: m.name, lower_limit: round(suggested.lcl), upper_limit: round(suggested.ucl) }
      : EMPTY);
    setError(null);
    setEditingId('new');
  };

  const startEdit = (item: ControlPlanItem) => {
    setDraft({
      metric_id: item.metric_id,
      variable: item.variable,
      measurement_frequency: item.measurement_frequency ?? '',
      owner: item.owner ?? '',
      lower_limit: item.lower_limit === null ? '' : String(item.lower_limit),
      upper_limit: item.upper_limit === null ? '' : String(item.upper_limit),
      reaction_plan: item.reaction_plan ?? '',
      audit_frequency: item.audit_frequency ?? '',
    });
    setError(null);
    setEditingId(item.id);
  };

  const pickMetric = (id: string) => {
    const m = metrics.find((x) => x.id === id);
    setDraft((d) => {
      const next = { ...d, metric_id: id || null };
      if (m && (!d.variable.trim() || metrics.some((x) => x.name === d.variable))) next.variable = m.name;
      if (m && suggested?.metricId === id && d.lower_limit === '' && d.upper_limit === '') {
        next.lower_limit = round(suggested.lcl);
        next.upper_limit = round(suggested.ucl);
      }
      return next;
    });
  };

  const save = async () => {
    if (!organizationId) return;
    const variable = draft.variable.trim();
    if (!variable) { setError('Name the variable you are controlling.'); return; }
    const lower = draft.lower_limit.trim() === '' ? null : Number(draft.lower_limit);
    const upper = draft.upper_limit.trim() === '' ? null : Number(draft.upper_limit);
    if ((lower !== null && !Number.isFinite(lower)) || (upper !== null && !Number.isFinite(upper))) { setError('Limits must be numbers.'); return; }
    if (lower !== null && upper !== null && lower > upper) { setError('The lower limit must not be above the upper limit.'); return; }
    const text = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const row = {
      metric_id: draft.metric_id,
      variable,
      measurement_frequency: text(draft.measurement_frequency),
      owner: text(draft.owner),
      lower_limit: lower,
      upper_limit: upper,
      reaction_plan: text(draft.reaction_plan),
      audit_frequency: text(draft.audit_frequency),
    };
    setSaving(true);
    setError(null);
    const { error: e } = editingId === 'new'
      ? await supabase.from('control_plan_items').insert({ ...row, organization_id: organizationId })
      : await supabase.from('control_plan_items').update(row).eq('id', editingId as string);
    setSaving(false);
    if (e) { setError(e.message); return; }
    setEditingId(null);
    load();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const { error: e } = await supabase.from('control_plan_items').delete().eq('id', deleting.id);
    setDeleting(null);
    if (e) setError(e.message);
    load();
  };

  const field = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-cyan-600 focus:border-transparent';
  const limitText = (item: ControlPlanItem) => {
    const u = metricUnit(item.metric_id);
    const fmt = (v: number) => `${v}${u && u !== 'units' ? ` ${u}` : ''}`;
    if (item.lower_limit !== null && item.upper_limit !== null) return `${fmt(item.lower_limit)} – ${fmt(item.upper_limit)}`;
    if (item.upper_limit !== null) return `≤ ${fmt(item.upper_limit)}`;
    if (item.lower_limit !== null) return `≥ ${fmt(item.lower_limit)}`;
    return '—';
  };

  const form = (
    <div className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 sm:p-5 space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Linked metric</span>
          <select value={draft.metric_id ?? ''} onChange={(e) => pickMetric(e.target.value)} className={`${field} mt-1 bg-white`}>
            <option value="">None</option>
            {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Control variable <span className="text-rose-600">*</span></span>
          <input value={draft.variable} onChange={(e) => setDraft({ ...draft, variable: e.target.value })} className={`${field} mt-1`} placeholder="e.g. Door-to-provider time" />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Lower limit</span>
          <input type="number" step="any" value={draft.lower_limit} onChange={(e) => setDraft({ ...draft, lower_limit: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Upper limit</span>
          <input type="number" step="any" value={draft.upper_limit} onChange={(e) => setDraft({ ...draft, upper_limit: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Measured</span>
          <input list="cp-frequencies" value={draft.measurement_frequency ?? ''} onChange={(e) => setDraft({ ...draft, measurement_frequency: e.target.value })} className={`${field} mt-1`} placeholder="e.g. Daily" />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Owner</span>
          <input value={draft.owner ?? ''} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} className={`${field} mt-1`} placeholder="Person or role" />
        </label>
        <label className="block text-sm md:col-span-2">
          <span className="font-medium text-slate-700">Reaction plan</span>
          <textarea rows={2} value={draft.reaction_plan ?? ''} onChange={(e) => setDraft({ ...draft, reaction_plan: e.target.value })} className={`${field} mt-1`} placeholder="What happens when a limit is crossed" />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Audited</span>
          <input list="cp-frequencies" value={draft.audit_frequency ?? ''} onChange={(e) => setDraft({ ...draft, audit_frequency: e.target.value })} className={`${field} mt-1`} placeholder="e.g. Monthly" />
        </label>
      </div>
      <datalist id="cp-frequencies">{FREQUENCIES.map((f) => <option key={f} value={f} />)}</datalist>
      {suggested && draft.metric_id === suggested.metricId && (
        <p className="text-xs text-slate-600">Suggested limits for this metric from its control chart: {round(suggested.lcl)} – {round(suggested.ucl)}.</p>
      )}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={saving} className="px-4 py-2 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer">
          {saving ? 'Saving…' : editingId === 'new' ? 'Add to plan' : 'Save changes'}
        </button>
        <button type="button" onClick={() => { setEditingId(null); setError(null); }} className="px-4 py-2 bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 text-sm font-semibold rounded-lg cursor-pointer">
          Cancel
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Control plan</h3>
          <p className="text-sm text-slate-600">What your organization monitors, who owns it, and how to react</p>
        </div>
        {editingId === null && (
          <button type="button" onClick={startAdd} className="inline-flex items-center px-4 py-2 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap">
            <i className="ri-add-line mr-1.5" aria-hidden="true"></i>
            Add control variable
          </button>
        )}
      </div>

      {editingId === 'new' && form}

      {loading ? (
        <p className="text-sm text-slate-500">Loading control plan…</p>
      ) : items.length === 0 && editingId !== 'new' ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
          <p className="text-sm text-slate-700 font-medium">No control variables yet</p>
          <p className="text-sm text-slate-500 mt-1">Add the measures that must stay in control once the improvement is in place.</p>
        </div>
      ) : items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-3 pr-4 font-medium">Control variable</th>
                <th className="py-3 pr-4 font-medium">Limits</th>
                <th className="py-3 pr-4 font-medium">Measured</th>
                <th className="py-3 pr-4 font-medium">Owner</th>
                <th className="py-3 pr-4 font-medium">Reaction plan</th>
                <th className="py-3 pr-4 font-medium">Audited</th>
                <th className="py-3 w-20"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="text-slate-700">
              {items.map((item) => editingId === item.id ? (
                <tr key={item.id}><td colSpan={7} className="py-3">{form}</td></tr>
              ) : (
                <tr key={item.id} className="border-b border-slate-100 last:border-0 align-top">
                  <td className="py-3 pr-4">
                    <div className="font-medium text-slate-900">{item.variable}</div>
                    {item.metric_id && metricName(item.metric_id) && metricName(item.metric_id) !== item.variable && (
                      <div className="text-xs text-slate-500">Metric: {metricName(item.metric_id)}</div>
                    )}
                    {item.project_id && (
                      <div className="mt-1 text-xs text-emerald-800">
                        <i aria-hidden="true" className="ri-shield-check-line mr-1" />
                        Sustaining {projectNames.get(item.project_id) ? `“${projectNames.get(item.project_id)}”` : 'a project'}
                        {item.monitor_until && (Date.parse(item.monitor_until) > Date.now()
                          ? ` · checked monthly until ${new Date(item.monitor_until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                          : ' · watch complete')}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 tabular-nums whitespace-nowrap">{limitText(item)}</td>
                  <td className="py-3 pr-4">{item.measurement_frequency || '—'}</td>
                  <td className="py-3 pr-4">{item.owner || '—'}</td>
                  <td className="py-3 pr-4 max-w-xs">{item.reaction_plan || '—'}</td>
                  <td className="py-3 pr-4">{item.audit_frequency || '—'}</td>
                  <td className="py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => startEdit(item)} disabled={editingId !== null} aria-label={`Edit ${item.variable}`} className="w-8 h-8 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer">
                        <i className="ri-edit-line" aria-hidden="true"></i>
                      </button>
                      <button type="button" onClick={() => setDeleting(item)} disabled={editingId !== null} aria-label={`Delete ${item.variable}`} className="w-8 h-8 grid place-items-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer">
                        <i className="ri-delete-bin-line" aria-hidden="true"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && editingId === null && <p role="alert" className="text-sm text-rose-700">{error}</p>}

      <ConfirmDialog
        isOpen={!!deleting}
        title="Remove control variable?"
        message={`"${deleting?.variable ?? ''}" will be removed from the control plan.`}
        confirmText="Remove"
        confirmVariant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
