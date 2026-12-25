// Who gets the executive report, and how often. The scheduler emails it
// weekly (Monday 8am) or monthly (the 1st, 8am) in the workspace's
// timezone. Admins and leaders manage the list; recipients don't need an
// account. At most 20 per workspace.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../hooks/useToast';

interface Subscription { id: string; email: string; frequency: 'weekly' | 'monthly'; last_sent_at: string | null }
interface Recipient { id: string; name: string; email: string }

const MANAGERS = ['admin', 'org_leader'];

export default function ExecReportSchedule({ open, onClose, teammates }: { open: boolean; onClose: () => void; teammates: Recipient[] }) {
  const { organizationId, userRole } = useAuth();
  const { showToast } = useToast();
  const canManage = MANAGERS.includes(userRole ?? '');
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [email, setEmail] = useState('');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('monthly');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!organizationId || !canManage) return;
    const { data } = await supabase.from('report_subscriptions').select('id, email, frequency, last_sent_at')
      .eq('organization_id', organizationId).order('created_at');
    setSubs((data ?? []) as Subscription[]);
  }, [organizationId, canManage]);

  useEffect(() => { if (open) load(); }, [open, load]);

  if (!open) return null;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!organizationId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) { showToast('Enter a valid email address.', 'warning'); return; }
    setBusy(true);
    const { error } = await supabase.from('report_subscriptions').insert({ organization_id: organizationId, email: value, frequency });
    setBusy(false);
    if (error) {
      showToast(error.code === '23505' ? 'That address already gets the report.'
        : error.code === 'P0001' ? error.message
        : error.code === '42501' ? 'Only admins and leaders can change who gets the report.'
        : 'Could not add them. Try again.', 'error');
      return;
    }
    setEmail('');
    showToast(`Added. They’ll get the ${frequency} report.`, 'success');
    load();
  };

  const remove = async (s: Subscription) => {
    const { error } = await supabase.from('report_subscriptions').delete().eq('id', s.id);
    if (error) showToast('Could not remove them.', 'error');
    else load();
  };

  const toggleFrequency = async (s: Subscription) => {
    const next = s.frequency === 'weekly' ? 'monthly' : 'weekly';
    const { error } = await supabase.from('report_subscriptions').update({ frequency: next }).eq('id', s.id);
    if (error) showToast('Could not change it.', 'error');
    else load();
  };

  const suggestions = teammates.filter((t) => t.email && !subs.some((s) => s.email === t.email.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="exec-report-title">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 id="exec-report-title" className="text-xl font-bold text-brand-900">Executive report</h3>
            <p className="mt-1 text-sm text-brand-600">
              An email summary for leaders: validated savings, projects, decisions waiting, alerts and the biggest metric changes.
              Weekly reports go out Monday at 8am, monthly ones on the 1st at 8am, in your workspace’s time zone.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-brand-100">
            <i className="ri-close-line text-xl text-brand-600" aria-hidden="true" />
          </button>
        </div>

        {!canManage ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Only admins and leaders can choose who gets the executive report.</p>
        ) : (
          <>
            <form onSubmit={add} className="flex flex-wrap items-end gap-2">
              <label className="min-w-[14rem] flex-1 text-xs font-medium text-brand-700">
                Email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} list="exec-report-teammates" placeholder="name@hospital.org"
                  className="mt-1 block min-h-[40px] w-full rounded-lg border border-brand-200 px-3 text-sm text-brand-900" />
                <datalist id="exec-report-teammates">
                  {suggestions.map((t) => <option key={t.id} value={t.email}>{t.name}</option>)}
                </datalist>
              </label>
              <label className="text-xs font-medium text-brand-700">
                How often
                <select value={frequency} onChange={(e) => setFrequency(e.target.value as 'weekly' | 'monthly')}
                  className="mt-1 block min-h-[40px] rounded-lg border border-brand-200 bg-white px-3 text-sm text-brand-900">
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
              <button type="submit" disabled={busy || subs.length >= 20}
                className="min-h-[40px] rounded-lg bg-ai-600 px-4 text-sm font-semibold text-white hover:bg-ai-700 disabled:opacity-50">
                {busy ? 'Adding…' : 'Add'}
              </button>
            </form>
            <p className="mt-2 text-xs text-brand-500">They don’t need a SigmaSense account. Up to 20 people.</p>

            <ul className="mt-4 divide-y divide-brand-100">
              {subs.length === 0 && <li className="py-3 text-sm text-brand-600">Nobody gets the report yet.</li>}
              {subs.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 py-3">
                  <span className="min-w-0 flex-1 break-all text-sm text-brand-900">{s.email}</span>
                  <button type="button" onClick={() => toggleFrequency(s)} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium capitalize text-brand-700 hover:bg-brand-100"
                    aria-label={`${s.email} gets it ${s.frequency}; switch to ${s.frequency === 'weekly' ? 'monthly' : 'weekly'}`}>
                    {s.frequency}
                  </button>
                  <span className="text-xs text-brand-500">{s.last_sent_at ? `last sent ${new Date(s.last_sent_at).toLocaleDateString()}` : 'not sent yet'}</span>
                  <button type="button" onClick={() => remove(s)} className="rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50">Remove</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
