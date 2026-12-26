/**
 * Workspace security settings: the pure parts (defaults, validation,
 * formatting), kept free of imports so they can be tested in Node.
 * The database enforces the settings; see the workspace_security_policies
 * migration.
 */
export interface SecuritySettings {
  two_factor_required: boolean;
  session_timeout: number;
  password_expiry_days: number;
  ip_whitelist: string[];
}

export interface RetentionSettings {
  enabled: boolean;
  metrics_days: number;
  logs_days: number;
  reports_days: number;
  enabled_by?: string;
  enabled_at?: string;
}

export const SECURITY_DEFAULTS: SecuritySettings = {
  two_factor_required: false,
  session_timeout: 30,
  password_expiry_days: 0,
  ip_whitelist: [],
};

export const RETENTION_DEFAULTS: RetentionSettings = {
  enabled: false,
  metrics_days: 1095,
  logs_days: 365,
  reports_days: 365,
};

export const RETENTION_MIN = { metrics_days: 365, logs_days: 90, reports_days: 90 } as const;

const num = (v: unknown, fallback: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

/** Fill in missing or malformed values so the tabs always have something valid to show. */
export function normalizeSecurity(raw: unknown): SecuritySettings {
  const s = (raw ?? {}) as Partial<Record<keyof SecuritySettings, unknown>>;
  return {
    two_factor_required: s.two_factor_required === true,
    session_timeout: num(s.session_timeout, SECURITY_DEFAULTS.session_timeout),
    password_expiry_days: num(s.password_expiry_days, SECURITY_DEFAULTS.password_expiry_days),
    ip_whitelist: Array.isArray(s.ip_whitelist) ? s.ip_whitelist.map(String) : [],
  };
}

export function normalizeRetention(raw: unknown): RetentionSettings {
  const r = (raw ?? {}) as Partial<Record<keyof RetentionSettings, unknown>>;
  return {
    ...(typeof r.enabled_by === 'string' ? { enabled_by: r.enabled_by } : {}),
    ...(typeof r.enabled_at === 'string' ? { enabled_at: r.enabled_at } : {}),
    enabled: r.enabled === true,
    metrics_days: num(r.metrics_days, RETENTION_DEFAULTS.metrics_days),
    logs_days: num(r.logs_days, RETENTION_DEFAULTS.logs_days),
    reports_days: num(r.reports_days, RETENTION_DEFAULTS.reports_days),
  };
}

const IPV4 = /^(\d{1,3})(\.\d{1,3}){3}(\/\d{1,2})?$/;
const IPV6 = /^[0-9a-f:]+(\/\d{1,3})?$/i;

/** Allow-list entries that are clearly not an address or range (the server checks properly). */
export function invalidAllowListEntries(list: string[]): string[] {
  return list.filter((e) => {
    const v = e.trim();
    if (IPV4.test(v)) {
      const [addr, bits] = v.split('/');
      return addr.split('.').some((p) => Number(p) > 255) || (bits !== undefined && Number(bits) > 32);
    }
    return !(v.includes(':') && IPV6.test(v));
  });
}

/** Whether saving these retention settings could delete data that the saved ones keep. */
export function retentionDeletesMore(before: RetentionSettings, after: RetentionSettings): boolean {
  if (!after.enabled) return false;
  if (!before.enabled) return true;
  return after.metrics_days < before.metrics_days || after.logs_days < before.logs_days || after.reports_days < before.reports_days;
}

export type RetentionCounts = Record<'metric_readings' | 'webhook_deliveries' | 'webhook_logs' | 'data_cleaning_logs' | 'ai_usage' | 'ai_investigations', number>;

export function describeCounts(c: RetentionCounts): string {
  const logs = c.webhook_deliveries + c.webhook_logs + c.data_cleaning_logs + c.ai_usage;
  const parts = [
    `${c.metric_readings.toLocaleString()} metric readings`,
    `${logs.toLocaleString()} activity log entries`,
    `${c.ai_investigations.toLocaleString()} AI investigations`,
  ];
  return parts.join(', ');
}

/** Session timeout for a workspace, in minutes, kept to the range the server accepts. */
export function sessionTimeoutMinutes(settings: unknown): number {
  const raw = (settings as { security?: { session_timeout?: unknown } } | null)?.security?.session_timeout;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n)) return 30;
  return Math.min(720, Math.max(5, Math.round(n)));
}

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 12) return 'Use at least 12 characters.';
  if (!/[a-z]/i.test(password) || !/\d/.test(password)) return 'Use letters and at least one number.';
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}
