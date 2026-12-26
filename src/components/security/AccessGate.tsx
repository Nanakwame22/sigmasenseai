import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { getMyAccess, needsTwoFactorCode, PROBLEM_TEXT, type MyAccess } from '../../services/accountSecurity';
import { PasswordChangeForm, TwoFactorCodeForm, TwoFactorSetup } from './SecurityForms';

const RECHECK_MS = 5 * 60 * 1000;

/**
 * Shows the workspace only when its security settings allow this session.
 *
 * The database already returns nothing to a blocked member; this explains
 * why and lets them fix it (set up or enter a two-factor code, change an
 * expired password) without leaving the page.
 */
export default function AccessGate({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const { organizationId, organization } = useAuth();
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [checked, setChecked] = useState(false);
  const [codeFirst, setCodeFirst] = useState(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    if (!organizationId) { setChecked(true); return; }
    lastCheck.current = Date.now();
    try {
      const a = await getMyAccess(organizationId);
      setAccess(a);
      if (a?.problems.includes('password_expired') && !a.problems.includes('two_factor')) {
        setCodeFirst(await needsTwoFactorCode());
      }
    } catch {
      // The database enforces the settings either way; don't hide the app
      // because this explanation could not be loaded.
      setAccess(null);
    } finally {
      setChecked(true);
    }
  }, [organizationId]);

  useEffect(() => { setChecked(false); void check(); }, [check]);

  // Settings can change, and people move between networks: look again when
  // the tab comes back into view, at most every few minutes.
  useEffect(() => {
    const onFocus = () => { if (Date.now() - lastCheck.current > RECHECK_MS) void check(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check]);

  if (!checked) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Checking access">
        <i className="ri-loader-4-line animate-spin text-2xl text-slate-400" aria-hidden="true"></i>
      </div>
    );
  }

  const problem = access?.problems[0];
  if (!access || !problem) return <>{children}</>;

  const text = problem === 'two_factor' && !access.two_factor_required
    ? { title: 'Enter your two-factor code', body: 'Two-factor sign-in is on for your account, so this session needs a code from your authenticator app.' }
    : PROBLEM_TEXT[problem];
  const icon = problem === 'two_factor' ? 'ri-shield-keyhole-line' : problem === 'password_expired' ? 'ri-lock-password-line' : 'ri-global-line';

  return (
    <div className="mx-auto max-w-lg py-8 sm:py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_16px_40px_-24px_rgba(11,31,41,0.35)] sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <i className={`${icon} text-xl`} aria-hidden="true"></i>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">{organization?.name ?? 'This workspace'}</p>
            <h1 className="mt-0.5 text-xl font-semibold text-slate-900">{text.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{text.body}</p>
          </div>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-6">
          {problem === 'two_factor' && (access.two_factor_enrolled
            ? <TwoFactorCodeForm onDone={check} />
            : <TwoFactorSetup onDone={check} />)}

          {problem === 'password_expired' && (codeFirst
            ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">First, confirm it's you with your two-factor code.</p>
                <TwoFactorCodeForm onDone={() => setCodeFirst(false)} />
              </div>
            )
            : <PasswordChangeForm onDone={check} submitLabel="Set new password and continue" />)}

          {problem === 'ip_blocked' && (
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">
              Your current address: <span className="font-mono font-medium text-slate-900">{access.ip ?? 'unknown'}</span>
              <p className="mt-1 text-xs text-slate-500">Send this to a workspace admin if it should be allowed.</p>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          <button type="button" onClick={() => void check()} className="font-medium text-teal-700 hover:underline cursor-pointer">Check again</button>
          <button type="button" onClick={onSignOut} className="text-slate-500 hover:text-slate-800 cursor-pointer">Sign out</button>
        </div>
      </div>
    </div>
  );
}
