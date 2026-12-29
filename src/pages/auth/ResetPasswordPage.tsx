import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { changePassword, needsTwoFactorCode, passwordProblem, verifyAnyTotp } from '../../services/accountSecurity';

async function verifyLink(code: string) {
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  // Supabase JS 2.57 returns the PKCE intent at runtime but omits it from AuthTokenResponse.
  if (error || !data.session || !('redirectType' in data) || data.redirectType !== 'PASSWORD_RECOVERY') {
    throw new Error('Invalid recovery link');
  }
  return { id: data.session.user.id, mfa: await needsTwoFactorCode() };
}

export default function ResetPasswordPage() {
  const exchange = useRef<ReturnType<typeof verifyLink> | null>(null);
  const [account, setAccount] = useState<{ id: string; mfa: boolean }>();
  const [state, setState] = useState<'checking' | 'invalid' | 'ready' | 'saving' | 'done'>('checking');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const code = new URLSearchParams(window.location.search).get('code');
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (code) exchange.current ??= verifyLink(code);
    if (!exchange.current) setState('invalid');
    exchange.current?.then(result => {
      if (active) { setAccount(result); setState('ready'); }
    }).catch(() => { if (active) setState('invalid'); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || state !== 'ready') return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get('password'));
    const problem = passwordProblem(password, String(fields.get('confirm')));
    if (problem) return setError(problem);
    setState('saving');
    setError('');
    try {
      const { data } = await supabase.auth.getUser();
      if (data.user?.id !== account.id) return setState('invalid');
      if (account.mfa) await verifyAnyTotp(String(fields.get('otp')));
      await changePassword(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password. Try again.');
      setState('ready');
      return;
    }
    setState('done');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      setError('Password changed. Sign out on your devices to close any remaining sessions.');
    }
  }

  return <main className="min-h-screen bg-slate-950 grid place-items-center p-5">
    <section className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 text-slate-900">
      <p className="font-semibold text-teal-700">SigmaSenseAI</p>
      <h1 className="text-2xl font-bold">{state === 'done' ? 'Password updated' : 'Set a new password'}</h1>
      {state === 'checking' && <p role="status">Checking your reset link…</p>}
      {state === 'invalid' && <p role="alert">This link is invalid or expired. Request a new one and open it in the same browser.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {account && (state === 'ready' || state === 'saving') && <form onSubmit={submit} className="space-y-4">
        <p>Use at least 12 characters, including letters and a number.</p>
        <label className="block">New password<input required type="password" name="password" autoComplete="new-password" className="w-full rounded-lg border p-3" /></label>
        <label className="block">Confirm password<input required type="password" name="confirm" autoComplete="new-password" className="w-full rounded-lg border p-3" /></label>
        {account.mfa && <label className="block">Authentication code<input required name="otp" inputMode="numeric" autoComplete="one-time-code" className="w-full rounded-lg border p-3" /></label>}
        <button disabled={state === 'saving'} className="w-full bg-teal-700 text-white rounded-lg p-3">Update password</button>
      </form>}
      {state !== 'done' && <Link className="block text-teal-700" to="/auth/forgot-password">Request another link</Link>}
      <Link className="block text-teal-700" to="/auth/login">Back to sign in</Link>
    </section>
  </main>;
}
