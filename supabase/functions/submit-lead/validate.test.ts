import { describe, expect, it } from 'vitest';
import { leadEmail, MIN_FILL_MS, validateLead } from './validate';

const base = { source: 'contact', name: 'Jane Smith', email: 'Jane@Example.com', company: 'Acme', fill_ms: 10_000 };

describe('validateLead', () => {
  it('accepts a contact request and lowercases the email', () => {
    const r = validateLead(base);
    expect(r.ok && r.lead).toMatchObject({ source: 'contact', name: 'Jane Smith', email: 'jane@example.com', company: 'Acme', phone: null });
  });

  it('joins first and last name from the demo form', () => {
    const r = validateLead({ ...base, source: 'demo', name: undefined, first_name: 'Jane', last_name: 'Smith' });
    expect(r.ok && r.lead.name).toBe('Jane Smith');
  });

  it('treats a filled honeypot as spam', () => {
    expect(validateLead({ ...base, website: 'http://spam' })).toEqual({ ok: false, spam: true });
  });

  it('treats a form filled too fast as spam', () => {
    expect(validateLead({ ...base, fill_ms: MIN_FILL_MS - 100 })).toEqual({ ok: false, spam: true });
  });

  it('rejects an unknown source, bad email, missing name or company', () => {
    expect(validateLead({ ...base, source: 'other' }).ok).toBe(false);
    expect(validateLead({ ...base, email: 'nope' }).ok).toBe(false);
    expect(validateLead({ ...base, name: '  ' }).ok).toBe(false);
    expect(validateLead({ ...base, company: '' }).ok).toBe(false);
    expect(validateLead(null).ok).toBe(false);
  });

  it('rejects messages over 500 characters', () => {
    expect(validateLead({ ...base, message: 'x'.repeat(501) }).ok).toBe(false);
  });

  it('drops an invalid preferred date and strips control characters', () => {
    const r = validateLead({ ...base, preferred_date: 'tomorrow', message: 'hi\u0000 there\nok' });
    expect(r.ok && r.lead.preferred_date).toBeNull();
    expect(r.ok && r.lead.message).toBe('hi there\nok');
  });
});

describe('leadEmail', () => {
  it('escapes HTML and skips empty fields', () => {
    const r = validateLead({ ...base, name: '<b>Eve</b>' });
    if (!r.ok) throw new Error('expected ok');
    const mail = leadEmail(r.lead);
    expect(mail.html).toContain('&lt;b&gt;Eve&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Eve');
    expect(mail.text).not.toContain('Phone');
    expect(mail.subject).toContain('contact request');
  });
});
