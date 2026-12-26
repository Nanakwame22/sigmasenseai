import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { getMyAccess, type MyAccess } from '../../../services/accountSecurity';
import {
  describeCounts,
  invalidAllowListEntries,
  RETENTION_MIN,
  type RetentionCounts,
  type RetentionSettings,
  type SecuritySettings,
} from '../../../services/workspaceSecurity';

export * from '../../../services/workspaceSecurity';

/**
 * Security and data-retention settings for a workspace. The database enforces
 * every option here (see the workspace_security_policies migration) and
 * rejects values that are out of range or would lock the admin out.
 */
export async function previewRetention(orgId: string, r: RetentionSettings): Promise<RetentionCounts> {
  const { data, error } = await supabase.rpc('ss_retention_preview', {
    p_org: orgId, p_metrics: r.metrics_days, p_logs: r.logs_days, p_reports: r.reports_days,
  });
  if (error) throw error;
  return data as RetentionCounts;
}

// ---------------------------------------------------------------------------

const FIELD = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20';

function Row({ title, help, children }: { title: string; help: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 border-b border-slate-100 py-5 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:gap-8">
      <div>
        <div className="text-sm font-medium text-slate-900">{title}</div>
        <div className="mt-1 text-sm text-slate-600">{help}</div>
      </div>
      <div>{children}</div>
    </div>
  );
}

function Toggle({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className={`relative inline-flex items-center ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <div className="h-6 w-11 rounded-full bg-slate-200 transition after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-teal-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-4 peer-focus-visible:ring-teal-300"></div>
    </label>
  );
}

export function SecurityTab({ orgId, value, onChange }: { orgId: string; value: SecuritySettings; onChange: (v: SecuritySettings) => void }) {
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [draft, setDraft] = useState(value.ip_whitelist.join('\n'));

  useEffect(() => { getMyAccess(orgId).then(setAccess).catch(() => setAccess(null)); }, [orgId]);
  useEffect(() => { setDraft(value.ip_whitelist.join('\n')); }, [value.ip_whitelist]);

  const set = (patch: Partial<SecuritySettings>) => onChange({ ...value, ...patch });
  const list = draft.split('\n').map((l) => l.trim()).filter(Boolean);
  const invalid = invalidAllowListEntries(list);
  const canRequire2fa = value.two_factor_required || access?.aal === 'aal2';
  const myIp = access?.ip ?? null;

  return (
    <div>
      <Row
        title="Require two-factor sign-in"
        help={canRequire2fa
          ? 'Every member must enter a code from an authenticator app. Members without one are asked to set it up before they can see any data.'
          : <>Turn on two-factor for <Link to="/dashboard/account" className="font-medium text-teal-700 hover:underline">your own account</Link> and sign in with it first, so you can't lock yourself out.</>}
      >
        <Toggle label="Require two-factor sign-in" checked={value.two_factor_required} disabled={!canRequire2fa} onChange={(v) => set({ two_factor_required: v })} />
      </Row>

      <Row title="Sign out after inactivity" help="Members are warned two minutes before, then signed out. Between 5 and 720 minutes.">
        <div className="flex items-center gap-2">
          <input
            type="number" min={5} max={720} value={value.session_timeout}
            onChange={(e) => set({ session_timeout: parseInt(e.target.value, 10) || 0 })}
            className={`${FIELD} w-28`} aria-label="Minutes of inactivity"
          />
          <span className="text-sm text-slate-600">minutes</span>
        </div>
        {(value.session_timeout < 5 || value.session_timeout > 720) && <p className="mt-1 text-xs text-red-600">Choose 5 to 720 minutes.</p>}
      </Row>

      <Row title="Password expiry" help="Members must choose a new password after this long. People who sign in with Google aren't affected.">
        <select value={value.password_expiry_days} onChange={(e) => set({ password_expiry_days: Number(e.target.value) })} className={FIELD} aria-label="Password expiry">
          <option value={0}>Never</option>
          {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>Every {d} days</option>)}
          {![0, 30, 60, 90, 180, 365].includes(value.password_expiry_days) && (
            <option value={value.password_expiry_days}>Every {value.password_expiry_days} days</option>
          )}
        </select>
      </Row>

      <Row
        title="IP allow-list"
        help={<>Only these addresses or ranges can open this workspace, one per line (for example <span className="font-mono">203.0.113.7</span> or <span className="font-mono">203.0.113.0/24</span>). Leave empty to allow any network. Live updates pause for members while a list is set; pages still load.</>}
      >
        <textarea
          value={draft}
          rows={5}
          onChange={(e) => { setDraft(e.target.value); set({ ip_whitelist: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean) }); }}
          placeholder="One address or range per line"
          className={`${FIELD} font-mono`}
          aria-label="Allowed addresses"
        />
        {invalid.length > 0 && <p className="mt-1 text-xs text-red-600">Not an address or range: {invalid.join(', ')}</p>}
        {myIp && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>Your address: <span className="font-mono text-slate-900">{myIp}</span></span>
            {!list.includes(myIp) && (
              <button
                type="button"
                onClick={() => { const next = [...list, myIp]; setDraft(next.join('\n')); set({ ip_whitelist: next }); }}
                className="font-medium text-teal-700 hover:underline cursor-pointer"
              >
                Add it
              </button>
            )}
          </div>
        )}
        {list.length > 0 && myIp && !list.includes(myIp) && (
          <p className="mt-1 text-xs text-amber-700">Saving is refused unless the list covers your own address.</p>
        )}
      </Row>
    </div>
  );
}

export function RetentionTab({ orgId, value, onChange }: { orgId: string; value: RetentionSettings; onChange: (v: RetentionSettings) => void }) {
  const [counts, setCounts] = useState<RetentionCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<RetentionSettings>) => { setCounts(null); onChange({ ...value, ...patch }); };

  const field = (key: keyof typeof RETENTION_MIN, title: string, help: string) => (
    <Row title={title} help={`${help} At least ${RETENTION_MIN[key]} days.`}>
      <div className="flex items-center gap-2">
        <input
          type="number" min={RETENTION_MIN[key]} value={value[key]} disabled={!value.enabled}
          onChange={(e) => set({ [key]: parseInt(e.target.value, 10) || 0 } as Partial<RetentionSettings>)}
          className={`${FIELD} w-32 disabled:bg-slate-50 disabled:text-slate-400`} aria-label={title}
        />
        <span className="text-sm text-slate-600">days</span>
      </div>
      {value.enabled && value[key] < RETENTION_MIN[key] && <p className="mt-1 text-xs text-red-600">Keep at least {RETENTION_MIN[key]} days.</p>}
    </Row>
  );

  const preview = async () => {
    setError(null);
    try { setCounts(await previewRetention(orgId, value)); }
    catch (e) { setError((e as { message?: string })?.message ?? 'Could not count the data.'); }
  };

  return (
    <div>
      <Row
        title="Delete old data automatically"
        help="Off: everything is kept. On: every night, data older than the periods below is permanently deleted, and each run is recorded in the audit log."
      >
        <Toggle label="Delete old data automatically" checked={value.enabled} onChange={(v) => set({ enabled: v })} />
      </Row>
      {field('metrics_days', 'Metric readings', 'Readings older than this are deleted, which shortens charts, trends and baselines.')}
      {field('logs_days', 'Activity logs', 'Webhook deliveries, data-cleaning runs and AI usage records.')}
      {field('reports_days', 'AI investigations', 'Finished investigations and their reports. Ones with proposals still waiting for you are kept.')}

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p className="flex items-start gap-2">
          <i className="ri-shield-check-line mt-0.5 text-teal-700" aria-hidden="true"></i>
          Audit logs and PHI access records are never deleted by this setting. HIPAA requires keeping them for at least six years.
        </p>
        {value.enabled && (
          <div className="mt-3 border-t border-slate-200 pt-3">
            <button type="button" onClick={preview} className="font-medium text-teal-700 hover:underline cursor-pointer">
              How much would be deleted today?
            </button>
            {counts && <p className="mt-1 text-slate-900">{describeCounts(counts)}.</p>}
            {error && <p className="mt-1 text-red-600">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
