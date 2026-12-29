// A small in-memory stand-in for Supabase, used by the browser tests.
//
// The app under test is built with VITE_PUBLIC_SUPABASE_URL=http://supabase.test,
// and every request to that host is answered here. Nothing reaches the real
// project, so the tests need no secrets and cannot change production data.
//
// It understands what the app actually sends: password sign-in, the
// two-factor challenge and verify calls, PostgREST reads with eq/in/is/neq
// filters, inserts, updates, deletes, exact counts, RPCs and edge functions.
// Database rules (RLS, the workspace security checks) are not simulated; the
// SQL tests in the migrations cover those. Tests set the answers they need.
import type { Page, Route } from '@playwright/test';

export const SUPABASE_URL = 'http://supabase.test';

export const ORG_ID = '11111111-1111-4111-8111-111111111111';
export const USER_ID = '22222222-2222-4222-8222-222222222222';
export const FACTOR_ID = '33333333-3333-4333-8333-333333333333';
export const EMAIL = 'e2e-admin@example.test';

type Row = Record<string, unknown>;

export interface FakeOptions {
  /** The user has a verified authenticator app. */
  twoFactor?: boolean;
  /** Start signed in (skips the sign-in page). */
  signedIn?: boolean;
  /** What ss_my_access reports; the access gate shows a panel for the first problem. */
  problems?: string[];
  ip?: string;
  tables?: Record<string, Row[]>;
  rpc?: Record<string, unknown>;
  functions?: Record<string, (body: Row) => unknown>;
}

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

function jwt(aal: 'aal1' | 'aal2') {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64url({ alg: 'HS256', typ: 'JWT' }),
    b64url({
      sub: USER_ID, email: EMAIL, role: 'authenticated', aud: 'authenticated', aal,
      amr: [{ method: 'password', timestamp: now }, ...(aal === 'aal2' ? [{ method: 'totp', timestamp: now }] : [])],
      session_id: 'e2e-session', iat: now, exp: now + 3600,
    }),
    Buffer.from('e2e-signature').toString('base64url'),
  ].join('.');
}

let idSeq = 0;
const newId = () => `00000000-0000-4000-8000-${String(++idSeq).padStart(12, '0')}`;

function parseValue(v: string): unknown {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

/** Applies the PostgREST filters in the query string that this fake understands. */
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [col, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(col)) continue;
    const negate = raw.startsWith('not.');
    const expr = negate ? raw.slice(4) : raw;
    const dot = expr.indexOf('.');
    const op = expr.slice(0, dot);
    const arg = expr.slice(dot + 1);
    const cell = row[col];
    let ok: boolean;
    switch (op) {
      case 'eq': ok = String(cell) === arg; break;
      case 'neq': ok = String(cell) !== arg; break;
      case 'is': ok = (cell ?? null) === parseValue(arg); break;
      case 'in': ok = arg.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(String(cell)); break;
      case 'ilike': ok = String(cell ?? '').toLowerCase() === arg.replace(/%/g, '').toLowerCase(); break;
      default: ok = true; // gte, lte, gt, lt, cs, …: not needed for these tests
    }
    if (negate ? ok : !ok) return false;
  }
  return true;
}

export class FakeSupabase {
  tables: Record<string, Row[]>;
  rpc: Record<string, unknown>;
  functions: Record<string, (body: Row) => unknown>;
  problems: string[];
  ip: string;
  twoFactor: boolean;
  aal: 'aal1' | 'aal2' = 'aal1';
  /** Every write the app sent, for assertions. */
  writes: { method: string; table: string; body: unknown }[] = [];
  functionCalls: { name: string; body: Row }[] = [];

  constructor(opts: FakeOptions = {}) {
    this.twoFactor = !!opts.twoFactor;
    this.problems = opts.problems ?? [];
    this.ip = opts.ip ?? '203.0.113.7';
    this.tables = {
      user_profiles: [{ id: USER_ID, full_name: 'E2E Admin' }],
      user_organizations: [{ id: newId(), user_id: USER_ID, organization_id: ORG_ID, role: 'admin', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
      organizations: [this.organization()],
      ...structuredClone(opts.tables ?? {}),
    };
    this.rpc = {
      ss_can_manage_integrations: true,
      ...opts.rpc,
    };
    this.functions = opts.functions ?? {};
  }

  organization() {
    return { id: ORG_ID, name: 'E2E Health', industry: 'healthcare', settings: {}, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  }

  user() {
    return {
      id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL,
      email_confirmed_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: 'E2E Admin' },
      factors: this.twoFactor
        ? [{ id: FACTOR_ID, factor_type: 'totp', status: 'verified', friendly_name: 'Authenticator app', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }]
        : [],
    };
  }

  session() {
    return {
      access_token: jwt(this.aal), token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e-refresh', user: this.user(),
    };
  }

  /** What ss_my_access returns, built from the current state. */
  access() {
    return {
      problems: this.problems, ip: this.ip, aal: this.aal,
      two_factor_required: false, two_factor_enrolled: this.twoFactor,
      has_password: true, password_changed_at: '2026-01-01T00:00:00Z', password_expires_at: null,
      session_timeout_minutes: 30,
    };
  }

  async install(page: Page, { signedIn = false }: { signedIn?: boolean } = {}) {
    if (signedIn) {
      if (this.twoFactor) this.aal = 'aal2';
      const stored = JSON.stringify(this.session());
      await page.addInitScript((s) => { window.localStorage.setItem('sigmasense-auth', s); }, stored);
    }
    await page.route(`${SUPABASE_URL}/**`, (route) => this.handle(route));
    // Realtime would retry forever against the fake host; keep it quiet.
    await page.routeWebSocket(/supabase\.test/, () => {});
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: body === undefined ? '' : JSON.stringify(body) });

    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' } });
    }
    const body = (() => { try { return req.postDataJSON() as Row; } catch { return {} as Row; } })();

    // ---- Auth -------------------------------------------------------------
    if (path === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password') {
        if (body.password !== 'correct-horse-42') return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        this.aal = 'aal1';
      }
      return json(200, this.session());
    }
    if (path === '/auth/v1/user') return json(200, this.user());
    if (path === '/auth/v1/logout') return json(204, undefined);
    const factor = path.match(/^\/auth\/v1\/factors\/([^/]+)\/(challenge|verify)$/);
    if (factor) {
      if (factor[2] === 'challenge') return json(200, { id: 'e2e-challenge', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
      if (body.code !== '123456') return json(422, { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
      this.aal = 'aal2';
      // A valid code clears a two-factor problem, as the database would.
      this.problems = this.problems.filter((p) => p !== 'two_factor');
      return json(200, this.session());
    }
    if (path.startsWith('/auth/v1/')) return json(200, {});

    // ---- Edge functions ---------------------------------------------------
    const fn = path.match(/^\/functions\/v1\/([^/]+)/);
    if (fn) {
      this.functionCalls.push({ name: fn[1], body });
      const handler = this.functions[fn[1]];
      return json(200, handler ? handler(body) : {});
    }

    // ---- RPC --------------------------------------------------------------
    const rpc = path.match(/^\/rest\/v1\/rpc\/([^/]+)/);
    if (rpc) {
      const name = rpc[1];
      if (name === 'ss_my_memberships') {
        return json(200, [{ membership: this.tables.user_organizations[0], organization: this.tables.organizations[0], problems: this.problems }]);
      }
      if (name === 'ss_my_access') return json(200, this.access());
      return json(200, name in this.rpc ? this.rpc[name] : null);
    }

    // ---- Tables -----------------------------------------------------------
    const table = path.match(/^\/rest\/v1\/([^/]+)/)?.[1];
    if (!table) return json(404, { message: 'not found' });
    const rows = (this.tables[table] ??= []);
    const prefer = req.headers()['prefer'] ?? '';
    const wantsObject = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const reply = (result: Row[]) => {
      // The Supabase client reads counts from Content-Range on the actual
      // response. Exposing it only on the OPTIONS preflight hides it from JS.
      const headers: Record<string, string> = { 'access-control-expose-headers': 'content-range' };
      if (prefer.includes('count=')) headers['content-range'] = `${result.length ? `0-${result.length - 1}` : '*'}/${result.length}`;
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...headers, 'access-control-allow-origin': '*' } });
      if (wantsObject) {
        if (result.length !== 1) return json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${result.length} rows` });
        return json(200, result[0], headers);
      }
      return json(200, result, headers);
    };

    switch (req.method()) {
      case 'GET':
      case 'HEAD': {
        let result = rows.filter((r) => matches(r, url.searchParams));
        const limit = Number(url.searchParams.get('limit'));
        if (limit) result = result.slice(0, limit);
        return reply(result);
      }
      case 'POST': {
        this.writes.push({ method: 'POST', table, body });
        const items = (Array.isArray(body) ? body : [body]).map((r) => ({ id: newId(), created_at: new Date().toISOString(), ...r }));
        rows.push(...items);
        return prefer.includes('return=representation') ? reply(items) : json(201, undefined);
      }
      case 'PATCH': {
        this.writes.push({ method: 'PATCH', table, body });
        const hit = rows.filter((r) => matches(r, url.searchParams));
        hit.forEach((r) => Object.assign(r, body));
        return prefer.includes('return=representation') ? reply(hit) : json(204, undefined);
      }
      case 'DELETE': {
        this.writes.push({ method: 'DELETE', table, body: url.search });
        const hit = rows.filter((r) => matches(r, url.searchParams));
        this.tables[table] = rows.filter((r) => !hit.includes(r));
        return prefer.includes('return=representation') ? reply(hit) : json(204, undefined);
      }
      default:
        return json(405, { message: 'method not allowed' });
    }
  }
}
