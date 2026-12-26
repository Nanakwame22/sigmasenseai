// Pure parts of the workspace access check (see orgAccess.ts), kept free of
// imports so they can be tested in Node.

export type AccessProblem = 'two_factor' | 'password_expired' | 'ip_blocked';

const MESSAGES: Record<AccessProblem, string> = {
  two_factor: 'This workspace requires two-factor sign-in. Sign in with your authentication code and try again.',
  password_expired: 'Your password has expired under this workspace\'s policy. Set a new password and try again.',
  ip_blocked: 'This workspace only allows access from approved network addresses, and yours is not on the list.',
};

/** The caller's address as the gateway saw it. */
export function clientIp(req: Request): string | null {
  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || req.headers.get('x-real-ip')?.trim() || null;
}

export function claims(jwt: string): Record<string, unknown> {
  try {
    const part = jwt.split('.')[1] ?? '';
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) ?? {};
  } catch {
    return {};
  }
}

/** The assurance level in a token the caller has already been verified with. */
export function tokenAal(jwt: string): string | null {
  const aal = claims(jwt).aal;
  return typeof aal === 'string' ? aal : null;
}

export function bearer(req: Request): string {
  return (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
}


export function accessMessage(problems: AccessProblem[]): string | null {
  return problems.length ? MESSAGES[problems[0]] ?? 'This workspace\'s security settings block this request.' : null;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Must match public.ss_request_ip(): hmac(ip|user|five-minute window). */
export async function signForward(key: CryptoKey, ip: string, userId: string, now = Date.now()): Promise<string> {
  const bucket = Math.floor(now / 1000 / 300);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ip}|${userId}|${bucket}`)));
}

