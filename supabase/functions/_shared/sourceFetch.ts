// Fetching a live data source safely, for the ETL runner and the
// fetch-source function.
//
// A source URL is typed in by a workspace member and fetched by our server,
// so it must not reach anything private: only https on standard ports, no
// credentials in the URL, no localhost / private / link-local / metadata
// addresses (checked on the hostname, on every DNS answer, and again on
// every redirect), with a timeout and a size limit.
//
// Sources can return JSON (optionally under a dotted path) or CSV, which
// covers published CSV files and Google Sheets shared by link.

export interface SourceConfig {
  base_url?: string;
  http_method?: string;
  /** 'json' (default), 'csv', or 'auto' (from the URL and content type). */
  format?: string;
  json_path?: string;
  auth_type?: string;
  auth_key_name?: string;
  /** Header names only; values live with the secret. */
  custom_header_names?: string[];
}

export interface SourceSecret {
  auth_key_value?: string | null;
  custom_headers?: Array<{ key: string; value: string }> | null;
}

export type Resolver = (host: string) => Promise<string[]>;

export class SourceError extends Error {}

const ALLOWED_PORTS = new Set(['', '443', '8443']);
const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp', '.intranet'];
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_RECORDS = 20000;
const TIMEOUT_MS = 20000;
const MAX_REDIRECTS = 3;

// ── Address checks ──────────────────────────────────────────────────────────

function ipv4Parts(ip: string): number[] | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((x) => x <= 255) ? p : null;
}

function blockedV4([a, b]: number[]): boolean {
  return a === 0 || a === 10 || a === 127 || a >= 224 // this host, private, loopback, multicast/reserved
    || (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT
    || (a === 169 && b === 254) // link-local, cloud metadata
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0) // IETF protocol assignments
    || (a === 198 && (b === 18 || b === 19)); // benchmarking
}

/** true if an IP address (v4 or v6) is not a public internet address. */
export function isBlockedAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) return blockedV4(v4);
  const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (!s.includes(':')) return true; // not an IP we understand: refuse
  if (s === '::' || s === '::1') return true;
  // IPv4-mapped / translated forms carry a v4 address at the end.
  const tail = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) return ipv4Parts(tail[1]) ? blockedV4(ipv4Parts(tail[1])!) : true;
  const mapped = s.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped) {
    const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
    return blockedV4([hi >> 8, hi & 255, lo >> 8, lo & 255]);
  }
  const first = parseInt(s.split(':')[0] || '0', 16);
  return (first & 0xfe00) === 0xfc00 // unique local fc00::/7
    || (first & 0xffc0) === 0xfe80 // link-local fe80::/10
    || (first & 0xff00) === 0xff00 // multicast
    || s.startsWith('64:ff9b:') // NAT64 (could reach private v4)
    || s.startsWith('2001:db8:'); // documentation
}

/** Checks a URL's shape before any network access; returns the parsed URL. */
export function checkUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new SourceError('That is not a valid web address.'); }
  if (url.protocol !== 'https:') throw new SourceError('Use an https:// address.');
  if (url.username || url.password) throw new SourceError('Don’t put a username or password in the address; use the authentication settings.');
  if (!ALLOWED_PORTS.has(url.port)) throw new SourceError('Only the standard https ports (443 or 8443) are allowed.');
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes('.') && !host.includes(':')) {
    throw new SourceError('That address points to a private network. Use a public https address.');
  }
  if ((ipv4Parts(host) || host.startsWith('[')) && isBlockedAddress(host)) {
    throw new SourceError('That address points to a private network. Use a public https address.');
  }
  return url;
}

/** Default resolver: Deno's DNS (A and AAAA). */
export const denoResolver: Resolver = async (host) => {
  // deno-lint-ignore no-explicit-any
  const D = (globalThis as any).Deno;
  if (!D?.resolveDns) throw new SourceError('DNS lookups are not available here.');
  const out: string[] = [];
  for (const type of ['A', 'AAAA']) {
    try { out.push(...(await D.resolveDns(host, type))); } catch { /* no records of this type */ }
  }
  return out;
};

async function checkHost(url: URL, resolve: Resolver) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (ipv4Parts(host) || host.includes(':')) return; // literal, already checked
  const ips = await resolve(host);
  if (!ips.length) throw new SourceError(`Could not find ${host}. Check the address.`);
  if (ips.some(isBlockedAddress)) throw new SourceError('That address points to a private network. Use a public https address.');
}

export interface FetchDeps {
  resolve?: Resolver;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

/** fetch() for user-supplied URLs: checks every hop, limits time and size, returns the body text. */
export async function safeFetchText(raw: string, init: RequestInit, deps: FetchDeps = {}) {
  const resolve = deps.resolve ?? denoResolver;
  const doFetch = deps.fetchImpl ?? fetch;
  const maxBytes = deps.maxBytes ?? MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? TIMEOUT_MS);
  try {
    let url = checkUrl(raw);
    let method = init.method ?? 'GET';
    for (let hop = 0; ; hop++) {
      await checkHost(url, resolve);
      const res = await doFetch(url.toString(), { ...init, method, redirect: 'manual', signal: controller.signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (hop >= MAX_REDIRECTS) throw new SourceError('The address redirected too many times.');
        url = checkUrl(new URL(res.headers.get('location')!, url).toString());
        if (res.status === 303) method = 'GET';
        continue;
      }
      if (!res.ok) throw new SourceError(`The source answered ${res.status}${res.statusText ? ` ${res.statusText}` : ''}.`);
      const declared = Number(res.headers.get('content-length') ?? 0);
      if (declared > maxBytes) throw new SourceError('The response is larger than 10 MB.');
      const reader = res.body?.getReader();
      if (!reader) return { text: '', contentType: res.headers.get('content-type') ?? '', url: url.toString() };
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) { await reader.cancel(); throw new SourceError('The response is larger than 10 MB.'); }
        chunks.push(value);
      }
      const all = new Uint8Array(size);
      let off = 0;
      for (const c of chunks) { all.set(c, off); off += c.length; }
      return { text: new TextDecoder().decode(all), contentType: res.headers.get('content-type') ?? '', url: url.toString() };
    }
  } catch (e) {
    if (e instanceof SourceError) throw e;
    if ((e as Error)?.name === 'AbortError') throw new SourceError('The source took longer than 20 seconds to answer.');
    throw new SourceError(`Could not reach the source: ${(e as Error)?.message ?? e}`);
  } finally {
    clearTimeout(timer);
  }
}

// ── Formats ─────────────────────────────────────────────────────────────────

/** RFC 4180 CSV: quoted fields, escaped quotes, commas and newlines in quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

/** CSV with a header row → records keyed by the (trimmed) headers. */
export function csvToRecords(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  if (rows.length < 1) return [];
  const headers = rows[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

/**
 * A Google Sheets link as its CSV export: a sheet shared with "anyone with
 * the link" (…/d/<id>/edit#gid=N) or published to the web (…/d/e/<id>/pubhtml).
 * Other URLs are returned unchanged.
 */
export function googleSheetsCsvUrl(raw: string): string {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return raw; }
  if (url.hostname !== 'docs.google.com' || !url.pathname.startsWith('/spreadsheets/')) return raw;
  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get('gid');
  const pub = url.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/);
  if (pub) {
    const out = new URL(`https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub`);
    out.searchParams.set('output', 'csv');
    if (gid) out.searchParams.set('gid', gid);
    if (url.searchParams.get('single')) out.searchParams.set('single', 'true');
    return out.toString();
  }
  const id = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  if (!id) return raw;
  const out = new URL(`https://docs.google.com/spreadsheets/d/${id}/export`);
  out.searchParams.set('format', 'csv');
  if (gid) out.searchParams.set('gid', gid);
  return out.toString();
}

export function extractJsonPath(data: unknown, path: string): Record<string, unknown>[] {
  let current = data;
  for (const key of (path ?? '').split('.').map((k) => k.trim()).filter(Boolean)) {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[key];
    } else {
      throw new SourceError(`The response has no "${path}" field. Check the data path.`);
    }
  }
  const list = Array.isArray(current) ? current : [current];
  return list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x));
}

export function buildHeaders(config: SourceConfig, secret: SourceSecret | null, format: 'json' | 'csv'): Record<string, string> {
  const headers: Record<string, string> = { Accept: format === 'csv' ? 'text/csv, text/plain;q=0.9, */*;q=0.5' : 'application/json' };
  const value = secret?.auth_key_value ?? '';
  if (config.auth_type === 'api_key' && config.auth_key_name && value) headers[config.auth_key_name] = value;
  else if (config.auth_type === 'bearer' && value) headers.Authorization = `Bearer ${value}`;
  else if (config.auth_type === 'basic' && config.auth_key_name && value) headers.Authorization = `Basic ${btoa(`${config.auth_key_name}:${value}`)}`;
  for (const h of secret?.custom_headers ?? []) {
    if (h?.key && h.value && /^[\w-]+$/.test(h.key)) headers[h.key] = h.value;
  }
  return headers;
}

const looksCsv = (url: string, contentType: string) =>
  /\.csv(\?|$)/i.test(new URL(url).pathname) || /output=csv|format=csv/i.test(url) || /text\/csv|application\/csv/i.test(contentType);

/** Fetches a source and returns its records (at most MAX_RECORDS). */
export async function fetchSourceRecords(config: SourceConfig, secret: SourceSecret | null, deps: FetchDeps = {}) {
  if (!config.base_url) throw new SourceError('The source has no address.');
  const wanted = (config.format ?? 'auto').toLowerCase();
  const url = googleSheetsCsvUrl(config.base_url);
  const sheets = url !== config.base_url.trim();
  const format: 'json' | 'csv' = wanted === 'csv' || sheets ? 'csv' : 'json';
  const method = (config.http_method ?? 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
  const res = await safeFetchText(url, { method, headers: buildHeaders(config, secret, format) }, deps);
  const csv = format === 'csv' || (wanted === 'auto' && looksCsv(res.url, res.contentType));
  let records: Record<string, unknown>[];
  if (csv) {
    if (/^\s*<(!doctype|html)/i.test(res.text)) {
      throw new SourceError(sheets
        ? 'Google returned a sign-in page. Share the sheet with “Anyone with the link” (Viewer), or publish it to the web as CSV.'
        : 'The address returned a web page, not CSV.');
    }
    records = csvToRecords(res.text);
  } else {
    let data: unknown;
    try { data = JSON.parse(res.text); } catch { throw new SourceError('The response is not valid JSON. If it is CSV, choose the CSV format.'); }
    records = extractJsonPath(data, config.json_path ?? '');
  }
  return { records: records.slice(0, MAX_RECORDS), total: records.length, format: csv ? 'csv' as const : 'json' as const, truncated: records.length > MAX_RECORDS };
}
