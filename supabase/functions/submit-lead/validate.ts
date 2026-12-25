// Checks and cleans a website lead (contact or book-a-demo form) before it is
// stored. Pure, so it can be unit-tested without Deno or a database.

export type LeadSource = 'contact' | 'demo';

export interface Lead {
  source: LeadSource;
  name: string;
  email: string;
  company: string | null;
  phone: string | null;
  job_title: string | null;
  industry: string | null;
  team_size: string | null;
  interest: string | null;
  preferred_date: string | null;
  message: string | null;
}

export type ValidationResult =
  | { ok: true; lead: Lead }
  | { ok: false; error: string }
  // Looks like a bot (honeypot filled or sent too fast): pretend it worked.
  | { ok: false; spam: true };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Forms filled faster than this are treated as bots. The browser measures
 * the time itself (fill_ms), so visitors' clocks don't matter.
 */
export const MIN_FILL_MS = 1500;

const LIMITS: Record<string, number> = {
  name: 200, company: 200, phone: 50, job_title: 200, industry: 100,
  team_size: 50, interest: 100, message: 2000,
};

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  // Drop control characters except newlines and tabs.
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return t ? t.slice(0, max) : null;
}

export function validateLead(body: unknown): ValidationResult {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid request.' };
  const b = body as Record<string, unknown>;

  // Honeypot: a hidden field people never see. Bots fill it.
  if (typeof b.website === 'string' && b.website.trim() !== '') return { ok: false, spam: true };
  const fillMs = Number(b.fill_ms);
  if (b.fill_ms !== undefined && (!Number.isFinite(fillMs) || fillMs < MIN_FILL_MS)) return { ok: false, spam: true };

  const source = b.source;
  if (source !== 'contact' && source !== 'demo') return { ok: false, error: 'Invalid form.' };

  const name =
    text(b.name, LIMITS.name) ??
    text([b.first_name, b.last_name].filter(x => typeof x === 'string').join(' '), LIMITS.name);
  if (!name) return { ok: false, error: 'Please enter your name.' };

  const email = text(b.email, 254)?.toLowerCase() ?? null;
  if (!email || !EMAIL.test(email)) return { ok: false, error: 'Please enter a valid email address.' };

  const company = text(b.company, LIMITS.company);
  if (!company) return { ok: false, error: 'Please enter your company.' };

  if (typeof b.message === 'string' && b.message.trim().length > 500) {
    return { ok: false, error: 'Message must be 500 characters or less.' };
  }

  const date = text(b.preferred_date, 10);
  const preferred_date = date && DATE.test(date) && !Number.isNaN(Date.parse(date)) ? date : null;

  return {
    ok: true,
    lead: {
      source,
      name,
      email,
      company,
      phone: text(b.phone, LIMITS.phone),
      job_title: text(b.job_title, LIMITS.job_title),
      industry: text(b.industry, LIMITS.industry),
      team_size: text(b.team_size, LIMITS.team_size),
      interest: text(b.interest, LIMITS.interest),
      preferred_date,
      message: text(b.message, LIMITS.message),
    },
  };
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Plain-text and HTML bodies for the team's notification email. */
export function leadEmail(lead: Lead) {
  const rows: Array<[string, string | null]> = [
    ['Form', lead.source === 'demo' ? 'Book a demo' : 'Contact'],
    ['Name', lead.name], ['Email', lead.email], ['Company', lead.company],
    ['Phone', lead.phone], ['Job title', lead.job_title], ['Industry', lead.industry],
    ['Team size', lead.team_size], ['Interested in', lead.interest],
    ['Preferred date', lead.preferred_date], ['Message', lead.message],
  ];
  const filled = rows.filter((r): r is [string, string] => Boolean(r[1]));
  return {
    subject: `New ${lead.source === 'demo' ? 'demo request' : 'contact request'}: ${lead.name} (${lead.company ?? lead.email})`.slice(0, 200),
    text: filled.map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: `<table cellpadding="6">${filled
      .map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(v).replace(/\n/g, '<br>')}</td></tr>`)
      .join('')}</table>`,
  };
}
