import { describe, expect, it } from 'vitest';
import {
  buildHeaders, checkUrl, csvToRecords, fetchSourceRecords, googleSheetsCsvUrl, isBlockedAddress, parseCsv, safeFetchText,
  type Resolver,
} from './sourceFetch';

const publicDns: Resolver = async () => ['93.184.216.34'];
const respond = (body: string, init: ResponseInit & { headers?: Record<string, string> } = {}) =>
  new Response(body, { status: 200, ...init });

describe('address checks', () => {
  it('blocks private, loopback, link-local, metadata and reserved addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
      '224.0.0.1', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1']) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });
  it('allows public addresses', () => {
    for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isBlockedAddress(ip), ip).toBe(false);
  });
  it('accepts public https URLs and refuses the rest', () => {
    expect(checkUrl('https://api.example.com/v1/data').hostname).toBe('api.example.com');
    expect(checkUrl('https://api.example.com:8443/x').port).toBe('8443');
    for (const bad of ['http://api.example.com', 'ftp://x.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://169.254.169.254/latest',
      'https://[::1]/', 'https://user:pass@api.example.com/', 'https://api.example.com:22/', 'https://intranet/', 'https://db.internal/x',
      'https://2130706433/', 'not a url']) {
      expect(() => checkUrl(bad), bad).toThrow();
    }
  });
});

describe('safeFetchText', () => {
  it('refuses a public-looking name that resolves to a private address', async () => {
    const fetchImpl = (async () => respond('{}')) as typeof fetch;
    await expect(safeFetchText('https://sneaky.example.com/', {}, { resolve: async () => ['10.0.0.5'], fetchImpl }))
      .rejects.toThrow(/private network/);
  });
  it('re-checks redirects and refuses one to a private address', async () => {
    const fetchImpl = (async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } })) as typeof fetch;
    await expect(safeFetchText('https://api.example.com/', {}, { resolve: publicDns, fetchImpl })).rejects.toThrow(/https/);
  });
  it('follows a safe redirect, and stops at the size limit', async () => {
    let calls = 0;
    const fetchImpl = (async (u: string) => {
      calls++;
      return u.includes('first') ? new Response(null, { status: 301, headers: { location: '/second' } }) : respond('x'.repeat(50));
    }) as unknown as typeof fetch;
    expect((await safeFetchText('https://api.example.com/first', {}, { resolve: publicDns, fetchImpl })).text).toHaveLength(50);
    expect(calls).toBe(2);
    await expect(safeFetchText('https://api.example.com/second', {}, { resolve: publicDns, fetchImpl, maxBytes: 10 })).rejects.toThrow(/10 MB/);
  });
  it('reports HTTP errors and timeouts plainly', async () => {
    const notFound = (async () => respond('nope', { status: 404, statusText: 'Not Found' })) as typeof fetch;
    await expect(safeFetchText('https://api.example.com/', {}, { resolve: publicDns, fetchImpl: notFound })).rejects.toThrow('The source answered 404 Not Found.');
    const slow = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as unknown as typeof fetch;
    await expect(safeFetchText('https://api.example.com/', {}, { resolve: publicDns, fetchImpl: slow, timeoutMs: 20 })).rejects.toThrow(/20 seconds/);
  });
});

describe('CSV', () => {
  it('handles quotes, commas, newlines in quotes, CRLF and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n"multi\nline",2\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"'], ['multi\nline', '2']]);
  });
  it('turns a header row into records and skips blank lines', () => {
    expect(csvToRecords('Metric,Value,Timestamp\nED Wait Time,42,2026-12-24\n\n,,\nLOS,3.1,2026-12-24\n')).toEqual([
      { Metric: 'ED Wait Time', Value: '42', Timestamp: '2026-12-24' },
      { Metric: 'LOS', Value: '3.1', Timestamp: '2026-12-24' },
    ]);
  });
});

describe('Google Sheets links', () => {
  it('turns shared and published sheet links into CSV exports', () => {
    expect(googleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/1AbC-dEf_123/edit#gid=456'))
      .toBe('https://docs.google.com/spreadsheets/d/1AbC-dEf_123/export?format=csv&gid=456');
    expect(googleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/1AbC/edit?usp=sharing'))
      .toBe('https://docs.google.com/spreadsheets/d/1AbC/export?format=csv');
    expect(googleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-1vT/pubhtml?gid=0&single=true'))
      .toBe('https://docs.google.com/spreadsheets/d/e/2PACX-1vT/pub?output=csv&gid=0&single=true');
    expect(googleSheetsCsvUrl('https://api.example.com/data.csv')).toBe('https://api.example.com/data.csv');
  });
});

describe('fetchSourceRecords', () => {
  it('reads JSON under a data path, with the secret only in the headers', async () => {
    let seen: Record<string, string> = {};
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      seen = init.headers as Record<string, string>;
      return respond(JSON.stringify({ data: { rows: [{ metric: 'Wait', value: 41 }, { metric: 'Wait', value: 43 }] } }));
    }) as unknown as typeof fetch;
    const r = await fetchSourceRecords({ base_url: 'https://api.example.com/v1', json_path: 'data.rows', auth_type: 'bearer' },
      { auth_key_value: 'tok_123' }, { resolve: publicDns, fetchImpl });
    expect(r.records).toHaveLength(2);
    expect(r.format).toBe('json');
    expect(seen.Authorization).toBe('Bearer tok_123');
  });
  it('reads a Google Sheet as CSV, and explains a private sheet', async () => {
    const csv = (async () => respond('Metric,Value\nWait,40\n', { headers: { 'content-type': 'text/csv' } })) as typeof fetch;
    const sheet = { base_url: 'https://docs.google.com/spreadsheets/d/abc/edit#gid=0' };
    const r = await fetchSourceRecords(sheet, null, { resolve: publicDns, fetchImpl: csv });
    expect(r.format).toBe('csv');
    expect(r.records).toEqual([{ Metric: 'Wait', Value: '40' }]);
    const login = (async () => respond('<!DOCTYPE html><html>Sign in</html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch;
    await expect(fetchSourceRecords(sheet, null, { resolve: publicDns, fetchImpl: login })).rejects.toThrow(/Anyone with the link/);
  });
  it('detects CSV from the content type in auto mode, and explains bad JSON paths', async () => {
    const csv = (async () => respond('a,b\n1,2\n', { headers: { 'content-type': 'text/csv; charset=utf-8' } })) as typeof fetch;
    expect((await fetchSourceRecords({ base_url: 'https://files.example.com/export' }, null, { resolve: publicDns, fetchImpl: csv })).records)
      .toEqual([{ a: '1', b: '2' }]);
    const json = (async () => respond('{"items":[]}')) as typeof fetch;
    await expect(fetchSourceRecords({ base_url: 'https://api.example.com/', format: 'json', json_path: 'data' }, null, { resolve: publicDns, fetchImpl: json }))
      .rejects.toThrow('The response has no "data" field. Check the data path.');
  });
  it('ignores unsafe custom header names', () => {
    const h = buildHeaders({ auth_type: 'none' }, { custom_headers: [{ key: 'X-Site', value: '7' }, { key: 'Bad Header\n', value: 'x' }] }, 'json');
    expect(h['X-Site']).toBe('7');
    expect(Object.keys(h)).not.toContain('Bad Header\n');
  });
});
