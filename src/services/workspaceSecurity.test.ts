import { describe, expect, it } from 'vitest';
import { invalidAllowListEntries, normalizeRetention, normalizeSecurity, passwordProblem, retentionDeletesMore, RETENTION_DEFAULTS, sessionTimeoutMinutes } from './workspaceSecurity';

describe('workspace security settings', () => {
  it('fills in missing settings with safe defaults (retention off, no expiry)', () => {
    expect(normalizeSecurity(undefined)).toEqual({ two_factor_required: false, session_timeout: 30, password_expiry_days: 0, ip_whitelist: [] });
    expect(normalizeRetention({ metrics_days: 365, logs_days: 90, reports_days: 180 }).enabled).toBe(false);
    expect(normalizeSecurity({ session_timeout: '45', ip_whitelist: ['1.2.3.4'] })).toMatchObject({ session_timeout: 45, ip_whitelist: ['1.2.3.4'] });
  });

  it('flags allow-list entries that are not addresses or ranges', () => {
    expect(invalidAllowListEntries(['203.0.113.7', '203.0.113.0/24', '2001:db8::/32'])).toEqual([]);
    expect(invalidAllowListEntries(['nope', '300.1.1.1', '10.0.0.0/40'])).toEqual(['nope', '300.1.1.1', '10.0.0.0/40']);
  });

  it('asks for confirmation only when a save could delete more data', () => {
    const on = { ...RETENTION_DEFAULTS, enabled: true };
    expect(retentionDeletesMore(RETENTION_DEFAULTS, on)).toBe(true);
    expect(retentionDeletesMore(on, { ...on, metrics_days: on.metrics_days + 30 })).toBe(false);
    expect(retentionDeletesMore(on, { ...on, logs_days: 90 })).toBe(true);
    expect(retentionDeletesMore(on, { ...on, enabled: false })).toBe(false);
  });

  it('keeps the session timeout in the range the server accepts', () => {
    expect(sessionTimeoutMinutes(null)).toBe(30);
    expect(sessionTimeoutMinutes({ security: { session_timeout: 2 } })).toBe(5);
    expect(sessionTimeoutMinutes({ security: { session_timeout: 60 } })).toBe(60);
  });

  it('checks new passwords before sending them', () => {
    expect(passwordProblem('short1', 'short1')).toMatch(/12 characters/);
    expect(passwordProblem('longpassword-without', 'longpassword-without')).toMatch(/number/);
    expect(passwordProblem('a-long-passw0rd', 'different')).toMatch(/match/);
    expect(passwordProblem('a-long-passw0rd', 'a-long-passw0rd')).toBeNull();
  });
});
