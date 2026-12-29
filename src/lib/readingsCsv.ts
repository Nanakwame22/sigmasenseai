// Turns a CSV of time-stamped readings into rows for ss_import_readings.
//
// Two layouts are understood:
//   wide:  Date, ED Wait Time, LWBS Rate, ...      one column per metric
//   long:  Date, Metric, Value[, Unit]             one row per reading
// Dates may be ISO (2026-12-01, 2026-12-01T08:00), or day/month vs
// month/day with "/" or "-" (worked out from the file when possible).

export interface ReadingRow {
  metric: string;
  timestamp: string;
  value: number;
  unit?: string;
}

export interface ParsedReadings {
  layout: 'wide' | 'long';
  dateColumn: string;
  metricColumns: string[];
  rows: ReadingRow[];
  dateOrder: 'iso' | 'mdy' | 'dmy';
  /** True when day/month order could not be decided from the data. */
  dateOrderAssumed: boolean;
  skippedCells: number;
  badDates: number;
  warnings: string[];
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((v) => v.trim()));
}

const DATE_HEADER = /^(date|time|timestamp|datetime|day|period|week|month|recorded|reading date|as of)\b/i;
const METRIC_HEADER = /^(metric|metric name|kpi|measure|name|indicator)$/i;
const VALUE_HEADER = /^(value|reading|amount|result|actual)$/i;
const UNIT_HEADER = /^(unit|units|uom)$/i;

export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/^\((.*)\)$/, '-$1').replace(/^([+-]?)[$€£]\s*/, '$1').replace(/\s*%$/, '');
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function decideDateOrder(values: string[]): { order: 'iso' | 'mdy' | 'dmy'; assumed: boolean } {
  const slashy = values.filter((v) => /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(v));
  if (slashy.length === 0) return { order: 'iso', assumed: false };
  let firstOver12 = false;
  let secondOver12 = false;
  for (const v of slashy) {
    const [a, b] = v.split(/[/-]/).map(Number);
    if (a > 12) firstOver12 = true;
    if (b > 12) secondOver12 = true;
  }
  if (firstOver12 && !secondOver12) return { order: 'dmy', assumed: false };
  if (secondOver12 && !firstOver12) return { order: 'mdy', assumed: false };
  return { order: 'mdy', assumed: true };
}

export function parseDate(raw: string, order: 'iso' | 'mdy' | 'dmy'): Date | null {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?$/i);
  if (m && order !== 'iso') {
    let [, a, b, y, hh, mm, ss, ap] = m;
    const year = y.length === 2 ? 2000 + Number(y) : Number(y);
    const month = order === 'dmy' ? Number(b) : Number(a);
    const day = order === 'dmy' ? Number(a) : Number(b);
    let hour = hh ? Number(hh) : 0;
    if (ap && (hour < 1 || hour > 12)) return null;
    if (hour > 23 || Number(mm) > 59 || Number(ss) > 59) return null;
    if (ap) hour = (hour % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
    const d = new Date(year, month - 1, day, hour, mm ? Number(mm) : 0, ss ? Number(ss) : 0);
    return d.getMonth() === month - 1 && d.getDate() === day ? d : null;
  }
  // ISO date only: treat as local midnight, not UTC.
  const isoDay = v.match(/^(\d{4})-(\d{2})-(\d{2})(?=$|[T ])/);
  if (isoDay) {
    const [, year, month, day] = isoDay.map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    if (v.length === 10) return date;
  }
  if (/^\d+$/.test(v)) return null;
  // Anything else must at least contain a four-digit year ("Dec 1, 2026",
  // "2026-12-01T08:00Z"); a bare number is never a date.
  if (!/\b\d{4}\b/.test(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseReadings(text: string, forceOrder?: 'mdy' | 'dmy'): ParsedReadings | { error: string } {
  let table: string[][];
  try { table = parseCsv(text); }
  catch { return { error: 'Check for a missing closing quote in the CSV.' }; }
  if (table.length < 2) return { error: 'The file needs a header row and at least one row of readings.' };
  const headers = table[0];
  const body = table.slice(1);
  if (headers.some(h => !h) || new Set(headers.map(h => h.toLowerCase())).size !== headers.length) {
    return { error: 'Give every column a unique, non-empty heading.' };
  }
  if (body.some(row => row.length > headers.length)) return { error: 'A row has extra columns. Quote values containing commas.' };

  let dateIdx = headers.findIndex((h) => DATE_HEADER.test(h));
  if (dateIdx === -1) {
    // Fall back to the first column whose values look like dates.
    dateIdx = headers.findIndex((_, i) => body.slice(0, 10).every((r) => !r[i] || parseDate(r[i], 'mdy') || parseDate(r[i], 'iso')) && body.some((r) => r[i]));
  }
  if (dateIdx === -1) return { error: 'No date column found. Name it "Date" (or Timestamp, Period, Week).' };

  const detected = decideDateOrder(body.map((r) => r[dateIdx] ?? ''));
  const order = detected.order === 'iso' ? 'iso' : forceOrder ?? detected.order;
  const metricIdx = headers.findIndex((h) => METRIC_HEADER.test(h));
  const valueIdx = headers.findIndex((h) => VALUE_HEADER.test(h));
  const unitIdx = headers.findIndex((h) => UNIT_HEADER.test(h));
  const layout: 'wide' | 'long' = metricIdx !== -1 && valueIdx !== -1 ? 'long' : 'wide';

  const rows: ReadingRow[] = [];
  let skippedCells = 0;
  let badDates = 0;

  const metricColumns = layout === 'wide'
    ? headers.map((h, i) => ({ h, i })).filter(({ h, i }) => i !== dateIdx && h !== '' && body.some((r) => parseNumber(r[i] ?? '') !== null))
    : [];

  for (const r of body) {
    const when = parseDate(r[dateIdx] ?? '', order);
    if (!when) { badDates++; continue; }
    const timestamp = when.toISOString();
    if (layout === 'long') {
      const name = (r[metricIdx] ?? '').trim();
      const value = parseNumber(r[valueIdx] ?? '');
      if (!name || value === null) { skippedCells++; continue; }
      rows.push({ metric: name, timestamp, value, unit: unitIdx !== -1 ? r[unitIdx] || undefined : undefined });
    } else {
      for (const { h, i } of metricColumns) {
        const raw = r[i] ?? '';
        if (raw.trim() === '') continue;
        const value = parseNumber(raw);
        if (value === null) { skippedCells++; continue; }
        rows.push({ metric: h.trim(), timestamp, value });
      }
    }
  }

  const warnings: string[] = [];
  // Deduplicate before chunking so previews and imports agree across batch boundaries.
  const unique = new Map<string, ReadingRow>();
  for (const row of rows) {
    const key = JSON.stringify([row.metric.toLowerCase(), row.timestamp]);
    const prior = unique.get(key);
    if (prior && (prior.value !== row.value || prior.unit !== row.unit)) {
      return { error: 'Conflicting readings for ' + row.metric + ' at ' + row.timestamp + '. Keep one value and unit per timestamp.' };
    }
    unique.set(key, row);
  }
  if (unique.size < rows.length) warnings.push('Repeated readings removed: ' + (rows.length - unique.size) + '.');
  if (badDates > 0) warnings.push(`${badDates} row${badDates === 1 ? '' : 's'} had a date that could not be read and ${badDates === 1 ? 'was' : 'were'} left out.`);
  if (skippedCells > 0) warnings.push(`${skippedCells} value${skippedCells === 1 ? ' was' : 's were'} not a number and left out.`);
  const future = rows.filter((x) => new Date(x.timestamp).getTime() > Date.now() + 3_600_000).length;
  if (future > 0) warnings.push(`${future} reading${future === 1 ? ' is' : 's are'} dated in the future and will be left out. Check the date order and time zone.`);

  return {
    layout,
    dateColumn: headers[dateIdx],
    metricColumns: layout === 'wide' ? metricColumns.map((c) => c.h) : [...new Set(rows.map((x) => x.metric))],
    rows: Array.from(unique.values()),
    dateOrder: order,
    dateOrderAssumed: detected.order !== 'iso' && detected.assumed && !forceOrder,
    skippedCells,
    badDates,
    warnings,
  };
}

/** A small example file using the organization's own metric names. */
export function templateCsv(metricNames: string[]): string {
  const names = (metricNames.length ? metricNames : ['ED Wait Time', 'LWBS Rate', 'Available Beds']).slice(0, 4);
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [['Date', ...names].map(esc).join(',')];
  for (let d = 2; d >= 0; d--) {
    const day = new Date(Date.now() - d * 86_400_000);
    const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    lines.push([iso, ...names.map(() => '')].join(','));
  }
  return lines.join('\n') + '\n';
}
