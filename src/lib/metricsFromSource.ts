// "Create metrics from this source": looks at a source's rows and suggests
// which column holds the date and which columns are numeric measures, with
// readable default names and units.

export interface ColumnSuggestion {
  field: string;
  /** Share of sampled rows whose value parses as a number. */
  numericShare: number;
  /** Share of sampled rows whose value parses as a date. */
  dateShare: number;
  sample: string[];
  name: string;
  unit: string;
}

const isNumeric = (v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v !== 'string' || !v.trim()) return false;
  return Number.isFinite(Number(v.replace(/,/g, '').trim()));
};

const isDate = (v: unknown) => {
  if (typeof v !== 'string' || v.trim().length < 6) return false;
  if (/^-?\d+(\.\d+)?$/.test(v.trim())) return false; // plain numbers aren't dates here
  return Number.isFinite(Date.parse(v));
};

/** "avg_wait_time" / "avgWaitTime" / "Avg Wait Time (min)" → "Avg wait time (min)". */
export function humanize(field: string): string {
  const spaced = field
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return field;
  // Leave all-lowercase run-together names (e.g. "pctinptbedsocc") as they are; people rename those.
  const lower = spaced.toLowerCase().replace(/\b(icu|ed|los|rsv|covid|er|or|id)\b/g, (m) => m.toUpperCase());
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** A unit guessed from the column name. */
export function guessUnit(field: string): string {
  const n = field.toLowerCase();
  const word = (w: string) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(n);
  if (/(pct|percent|%)/.test(n) || word('rate')) return '%';
  if (/bed/.test(n)) return 'beds';
  if (word('min') || word('mins') || /minute/.test(n)) return 'min';
  if (word('hr') || word('hrs') || /hour/.test(n)) return 'hours';
  if (/(adm|patient|visit|arriv|census)/.test(n)) return 'patients';
  if (/(cost|revenue|usd|\$)/.test(n)) return 'USD';
  return '';
}

export function suggestColumns(rows: Record<string, unknown>[], sampleSize = 200): {
  columns: ColumnSuggestion[];
  timestampField: string | null;
  valueFields: string[];
} {
  const sample = rows.slice(0, sampleSize);
  const fields = [...new Set(sample.flatMap((r) => Object.keys(r)))];
  const columns = fields.map((field) => {
    const values = sample.map((r) => r[field]).filter((v) => v !== undefined && v !== null && v !== '');
    const n = Math.max(1, values.length);
    return {
      field,
      numericShare: values.filter(isNumeric).length / n,
      dateShare: values.filter(isDate).length / n,
      sample: values.slice(0, 3).map((v) => String(v)),
      name: humanize(field),
      unit: guessUnit(field),
    };
  });
  const byDateName = columns.filter((c) => /(date|time|week|day|period|month|timestamp|at)$/i.test(c.field) || /date|time|week/i.test(c.field));
  const timestamp = [...byDateName, ...columns]
    .filter((c) => c.dateShare >= 0.8)
    .sort((a, b) => b.dateShare - a.dateShare)[0] ?? null;
  const valueFields = columns
    .filter((c) => c.field !== timestamp?.field && c.numericShare >= 0.8)
    .map((c) => c.field);
  return { columns, timestampField: timestamp?.field ?? null, valueFields };
}
