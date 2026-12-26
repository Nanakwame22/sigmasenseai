import { supabase } from '../lib/supabase';

export { passwordProblem, sessionTimeoutMinutes } from './workspaceSecurity';

/**
 * Workspace security settings, as they apply to the signed-in user.
 *
 * The database enforces them (public.ss_access_problems): while a problem is
 * listed, the member's queries return nothing for that workspace. These
 * helpers let the app explain why and walk the member through the fix.
 */
export type AccessProblem = 'two_factor' | 'password_expired' | 'ip_blocked';

export interface MyAccess {
  problems: AccessProblem[];
  ip: string | null;
  aal: 'aal1' | 'aal2' | string;
  two_factor_required: boolean;
  two_factor_enrolled: boolean;
  has_password: boolean;
  password_changed_at: string | null;
  password_expires_at: string | null;
  session_timeout_minutes: number;
}

export async function getMyAccess(organizationId: string): Promise<MyAccess | null> {
  const { data, error } = await supabase.rpc('ss_my_access', { p_org: organizationId });
  if (error) throw error;
  return (data as MyAccess | null) ?? null;
}

// ---------------------------------------------------------------------------
// Two-factor (authenticator app codes).

export interface TotpFactor {
  id: string;
  friendly_name?: string | null;
  status: 'verified' | 'unverified' | string;
  created_at?: string;
}

export async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return (data?.totp ?? []) as TotpFactor[];
}

/** True when this session should be asked for a code (a verified factor exists, session is not yet aal2). */
export async function needsTwoFactorCode(): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return false;
  return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}

export interface Enrollment {
  factorId: string;
  qrCode: string; // SVG data URI
  secret: string;
}

export async function startTotpEnrollment(): Promise<Enrollment> {
  // Abandoned set-ups leave unverified factors behind; clear them first so the
  // name stays free and the list stays clean.
  for (const f of await listTotpFactors()) {
    if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Authenticator app ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks a 6-digit code. On success the session is upgraded to two-factor (aal2). */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) throw new Error('Enter the 6-digit code from your authenticator app.');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
  if (error) throw new Error(error.message.includes('Invalid') ? 'That code is not right. Check the time on your phone and try the newest code.' : error.message);
}

export async function verifyAnyTotp(code: string): Promise<void> {
  const factor = (await listTotpFactors()).find((f) => f.status === 'verified');
  if (!factor) throw new Error('Set up an authenticator app first.');
  await verifyTotp(factor.id, code);
}

export async function removeTotpFactor(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Passwords.

export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (/same.*password|different from the old/i.test(error.message)) throw new Error('Choose a password you have not used here before.');
    if (/reauthenticat|aal2/i.test(error.message)) throw new Error('Enter your two-factor code first, then set the new password.');
    throw error;
  }
}

export const PROBLEM_TEXT: Record<AccessProblem, { title: string; body: string }> = {
  two_factor: {
    title: 'Two-factor sign-in required',
    body: 'This workspace requires a code from an authenticator app each time you sign in.',
  },
  password_expired: {
    title: 'Your password has expired',
    body: 'This workspace asks members to change their password regularly. Set a new one to continue.',
  },
  ip_blocked: {
    title: 'Not on an approved network',
    body: 'This workspace only allows access from approved network addresses. Connect from an approved network (for example the office or VPN), or ask an admin to add your address.',
  },
};
