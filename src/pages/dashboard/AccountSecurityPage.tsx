import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { PasswordChangeForm, TwoFactorSetup } from '../../components/security/SecurityForms';
import { getMyAccess, listTotpFactors, removeTotpFactor, type MyAccess, type TotpFactor } from '../../services/accountSecurity';

const fmt = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

function Section({ icon, title, intro, children }: { icon: string; title: string; intro: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <i className={`${icon} text-lg`} aria-hidden="true"></i>
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-sm text-slate-600">{intro}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function AccountSecurityPage() {
  const { user, organizationId, organization } = useAuth();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [removing, setRemoving] = useState<TotpFactor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFactors((await listTotpFactors()).filter((f) => f.status === 'verified'));
      setAccess(organizationId ? await getMyAccess(organizationId) : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your security settings.');
    }
  }, [organizationId]);

  useEffect(() => { void load(); }, [load]);

  const enrolled = factors.length > 0;

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await removeTotpFactor(removing.id);
      setNotice('Two-factor sign-in is off for your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the authenticator app.');
    } finally {
      setRemoving(null);
      void load();
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Your account security</h1>
        <p className="mt-1 text-sm text-slate-600">Signed in as {user?.email}. These settings apply to you in every workspace.</p>
      </header>

      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <i className="ri-checkbox-circle-line" aria-hidden="true"></i>{notice}
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <i className="ri-error-warning-line" aria-hidden="true"></i>{error}
        </div>
      )}

      <Section
        icon="ri-shield-keyhole-line"
        title="Two-factor sign-in"
        intro="After your password, you also enter a code from an authenticator app on your phone."
      >
        {enrolled && !settingUp ? (
          <div className="space-y-3">
            {factors.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                <div>
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true"></span>
                    On · {f.friendly_name || 'Authenticator app'}
                  </p>
                  <p className="text-xs text-slate-500">Added {fmt(f.created_at)}</p>
                </div>
                <button type="button" onClick={() => setRemoving(f)} className="text-sm font-medium text-red-600 hover:underline cursor-pointer">Remove</button>
              </div>
            ))}
            {access?.two_factor_required && (
              <p className="text-xs text-slate-500">{organization?.name ?? 'Your workspace'} requires two-factor sign-in.</p>
            )}
          </div>
        ) : settingUp ? (
          <TwoFactorSetup
            onDone={() => { setSettingUp(false); setNotice('Two-factor sign-in is on. You’ll be asked for a code when you sign in.'); void load(); }}
            onCancel={() => setSettingUp(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Off.{access?.two_factor_required ? ` ${organization?.name ?? 'Your workspace'} requires it.` : ''}
            </p>
            <button type="button" onClick={() => setSettingUp(true)} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 cursor-pointer">
              <i className="ri-add-line" aria-hidden="true"></i>Set up an authenticator app
            </button>
          </div>
        )}
      </Section>

      <Section icon="ri-lock-password-line" title="Password" intro="Change the password you use to sign in.">
        {access?.has_password === false ? (
          <p className="text-sm text-slate-600">You sign in with Google, so there is no SigmaSense password to change.</p>
        ) : (
          <div className="space-y-5">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 px-4 py-3">
                <dt className="text-xs text-slate-500">Last changed</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{fmt(access?.password_changed_at)}</dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-4 py-3">
                <dt className="text-xs text-slate-500">Expires</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{access?.password_expires_at ? fmt(access.password_expires_at) : 'Never'}</dd>
              </div>
            </dl>
            <div className="max-w-sm">
              <PasswordChangeForm onDone={() => { setNotice('Your password has been changed.'); void load(); }} />
            </div>
          </div>
        )}
      </Section>

      <Section icon="ri-global-line" title="This connection" intro="What the workspace's network rules see for this session.">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 px-4 py-3">
            <dt className="text-xs text-slate-500">Network address</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900">{access?.ip ?? '—'}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-4 py-3">
            <dt className="text-xs text-slate-500">Signed in with</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{access?.aal === 'aal2' ? 'Password and two-factor code' : 'Password only'}</dd>
          </div>
        </dl>
      </Section>

      <ConfirmDialog
        isOpen={removing !== null}
        title="Remove two-factor sign-in?"
        message={access?.two_factor_required
          ? `${organization?.name ?? 'Your workspace'} requires two-factor sign-in, so you will lose access until you set it up again.`
          : 'You will sign in with just your password.'}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
