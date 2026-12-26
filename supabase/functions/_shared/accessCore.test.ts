import { describe, expect, it } from 'vitest';
import { accessMessage, clientIp, signForward, tokenAal } from './accessCore';

const key = () => crypto.subtle.importKey('raw', new TextEncoder().encode('test-key'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('signForward', () => {
  it('matches the signature the database computes', async () => {
    // select encode(extensions.hmac('203.0.113.7|0b1374da-…|5934400', 'test-key', 'sha256'), 'hex')
    const sig = await signForward(await key(), '203.0.113.7', '0b1374da-67bb-4c62-a00c-d2ac30082e40', 5934400 * 300 * 1000 + 120_000);
    expect(sig).toBe('214a7b042f8a9316255d897fc95cd13245a26a426a5ad7687d6e4d315ea0ac87');
  });
});

describe('clientIp', () => {
  it('prefers the address the gateway set over forwarded ones', () => {
    const req = new Request('https://x', { headers: { 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '10.0.0.1, 1.1.1.1' } });
    expect(clientIp(req)).toBe('198.51.100.7');
    expect(clientIp(new Request('https://x', { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }))).toBe('203.0.113.9');
    expect(clientIp(new Request('https://x'))).toBeNull();
  });
});

describe('tokenAal', () => {
  it('reads the assurance level from the token', () => {
    expect(tokenAal(`h.${b64url({ sub: 'u', aal: 'aal2' })}.s`)).toBe('aal2');
    expect(tokenAal('not-a-token')).toBeNull();
  });
});

describe('accessMessage', () => {
  it('explains the first problem, or nothing when access is allowed', () => {
    expect(accessMessage([])).toBeNull();
    expect(accessMessage(['ip_blocked'])).toMatch(/approved network addresses/);
  });
});
