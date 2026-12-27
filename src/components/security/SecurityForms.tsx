import { useEffect, useState, type FormEvent } from 'react';
import {
  changePassword,
  passwordProblem,
  startTotpEnrollment,
  verifyAnyTotp,
  verifyTotp,
  type Enrollment,
} from '../../services/accountSecurity';

const INPUT = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20';
const PRIMARY = 'inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer';
const GHOST = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer';

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm text-red-600">
      <i className="ri-error-warning-line mt-0.5" aria-hidden="true"></i>
      {message}
    </p>
  );
}

function CodeInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <input
      id="totp-code"
      inputMode="numeric"
      autoComplete="one-time-code"
      // Spaces are allowed: apps show codes as "123 456", and a digits-only
      // pattern made the browser silently refuse to submit those.
      pattern="[0-9 ]*"
      maxLength={7}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, ''))}
      placeholder="123 456"
      className={`${INPUT} font-mono text-lg tracking-[0.3em]`}
    />
  );
}

/** Asks for the current code from an authenticator app that is already set up. */
export function TwoFactorCodeForm({ onDone, autoFocus = true }: { onDone: () => void; autoFocus?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyAnyTotp(code);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="totp-code" className="block text-sm font-medium text-slate-700">Authentication code</label>
      <CodeInput value={code} onChange={setCode} autoFocus={autoFocus} />
      <p className="text-xs text-slate-500">Open your authenticator app and enter the 6-digit code for SigmaSense.</p>
      <ErrorText message={error} />
      <button type="submit" disabled={busy || code.replace(/\s/g, '').length !== 6} className={`${PRIMARY} w-full`}>
        {busy && <i className="ri-loader-4-line animate-spin" aria-hidden="true"></i>}
        Verify
      </button>
    </form>
  );
}

/** Sets up an authenticator app: QR code, manual key, then a first code. */
export function TwoFactorSetup({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    let cancelled = false;
    startTotpEnrollment()
      .then((e) => { if (!cancelled) setEnrollment(e); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not start two-factor set-up.'); });
    return () => { cancelled = true; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    setBusy(true);
    setError(null);
    try {
      await verifyTotp(enrollment.factorId, code);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <ol className="space-y-4 text-sm text-slate-700">
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-700">1</span>
          <span>Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password.</span>
        </li>
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-700">2</span>
          <div className="min-w-0 flex-1">
            <span>Scan this code with the app.</span>
            <div className="mt-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-slate-200 bg-white p-2">
                {enrollment ? (
                  <img src={enrollment.qrCode} alt="QR code for your authenticator app" className="h-full w-full" />
                ) : (
                  <i className="ri-loader-4-line animate-spin text-2xl text-slate-400" aria-label="Loading"></i>
                )}
              </div>
              {enrollment && (
                <div className="min-w-0 text-xs text-slate-500">
                  <button type="button" onClick={() => setShowKey((v) => !v)} className="font-medium text-teal-700 underline-offset-2 hover:underline cursor-pointer">
                    {showKey ? 'Hide the set-up key' : 'Can’t scan? Enter a key instead'}
                  </button>
                  {showKey && (
                    <code className="mt-2 block break-all rounded-md bg-slate-100 px-2 py-1.5 font-mono text-[13px] text-slate-800">{enrollment.secret}</code>
                  )}
                </div>
              )}
            </div>
          </div>
        </li>
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-700">3</span>
          <span>Enter the 6-digit code the app shows.</span>
        </li>
      </ol>
      <form onSubmit={submit} className="space-y-3">
        <CodeInput value={code} onChange={setCode} />
        <ErrorText message={error} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={!enrollment || busy || code.replace(/\s/g, '').length !== 6} className={PRIMARY}>
            {busy && <i className="ri-loader-4-line animate-spin" aria-hidden="true"></i>}
            Turn on two-factor
          </button>
          {onCancel && <button type="button" onClick={onCancel} className={GHOST}>Cancel</button>}
        </div>
      </form>
    </div>
  );
}

/** Sets a new password for the signed-in user. */
export function PasswordChangeForm({ onDone, submitLabel = 'Set new password' }: { onDone: () => void; submitLabel?: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError(null);
    try {
      await changePassword(password);
      setPassword('');
      setConfirm('');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">New password</label>
        <input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${INPUT} mt-1`} />
        <p className="mt-1 text-xs text-slate-500">At least 12 characters, with letters and a number.</p>
      </div>
      <div>
        <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-700">Confirm new password</label>
        <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${INPUT} mt-1`} />
      </div>
      <ErrorText message={error} />
      <button type="submit" disabled={busy || !password || !confirm} className={PRIMARY}>
        {busy && <i className="ri-loader-4-line animate-spin" aria-hidden="true"></i>}
        {submitLabel}
      </button>
    </form>
  );
}
