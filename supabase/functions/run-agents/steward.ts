// Data steward agent: watches the data itself, so problems are caught before
// they turn into wrong alerts, empty CPI scores or misleading reports.
//
//   1. Stopped feeds: a metric that used to report has gone quiet for much
//      longer than its normal gap between readings -> one notice per
//      workspace listing them, filed once per outage.
//   2. Never reported: metrics that have never received a reading -> one
//      low-priority notice, so admins connect or remove them.
//   3. Unit mix-ups: the target and the readings are on different scales
//      (65 vs 0.15), a "%" metric whose readings are all 0-1 fractions, or no
//      unit although the name says one ("Avg Length of Stay (min)") -> one
//      notice listing them.
//   4. CPI data sources: a CPI input with no data whose measure exists under
//      another name -> proposes the mapping, with the unit conversion, for an
//      admin to approve (kind 'set_cpi_mapping').
//
// Pure: takes rows, returns findings. No AI model is involved.
import type { Finding } from './followThrough.ts';

export interface StewardReading { value: number; timestamp: string }

export interface StewardMetric {
  id: string;
  name: string;
  unit: string | null;
  target_value: number | null;
  data_source_id: string | null;
  created_at: string | null;
  /** The most recent readings, any order. Empty when it never reported. */
  recent: StewardReading[];
  /** All-time reading count, when known (only used in wording). */
  count?: number;
}

export interface ExistingMapping { input_key: string; metric_id: string }

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** A feed is "stopped" after this many normal gaps without a reading... */
const SILENT_GAPS = 3;
/** ...and never sooner than this. */
const MIN_SILENT_MS = 2 * DAY;
/** Without enough readings to know the cadence, wait this long. */
const UNKNOWN_CADENCE_SILENT_MS = 7 * DAY;
/** New metrics get this long before "never reported" applies. */
const EMPTY_GRACE_MS = 7 * DAY;
/** Target vs typical reading ratio beyond which units probably differ. */
const SCALE_RATIO = 20;
const MIN_READINGS_FOR_UNITS = 5;
const LIST_MAX = 15;

// ---------- CPI inputs ----------
// Mirrors src/lib/cpiInputs.ts (the edge function can't import app code); a
// unit test keeps the two in step.
type UnitKind = 'minutes' | 'hours' | 'days' | 'percent' | 'fraction';

export interface StewardCpiInput {
  key: string;
  domains: string[];
  /** Accepted units and the scale that converts each into the input's unit. */
  units: Partial<Record<UnitKind, { label: string; scale: number }>> | null;
  all: RegExp[];
  none?: RegExp[];
}

const ED = /\b(ed|emergency|er)\b/i;

export const STEWARD_CPI_INPUTS: StewardCpiInput[] = [
  {
    key: 'ED Wait Time', domains: ['Emergency Department'],
    units: { minutes: { label: 'Minutes', scale: 1 }, hours: { label: 'Hours', scale: 60 } },
    all: [/\bwait/i, ED], none: [/score|risk/i],
  },
  {
    key: 'LOS Average Hours', domains: ['Inpatient Flow'],
    units: { hours: { label: 'Hours', scale: 1 }, minutes: { label: 'Minutes', scale: 1 / 60 }, days: { label: 'Days', scale: 24 } },
    all: [/length of stay|\blos\b/i], none: [ED, /score|risk/i],
  },
  {
    key: 'Available Beds', domains: ['Bed Management'], units: null,
    all: [/\b(available|free|open)\b/i, /\bbeds?\b/i], none: [/rate|%|score/i],
  },
  {
    key: 'Occupied Beds', domains: ['Emergency Department', 'Bed Management'], units: null,
    all: [/\boccupied\b/i, /\bbeds?\b/i], none: [/rate|occupancy|%|score/i],
  },
  {
    key: 'Critical Labs Unacknowledged', domains: ['Laboratory'], units: null,
    all: [/critical/i, /\blabs?\b|result|value/i, /unack|not ack|pending|open|outstanding/i], none: [/rate|%/i],
  },
  {
    key: 'Patients Per Nurse', domains: ['Staffing'], units: null,
    all: [/(patients?|census).*\b(per|to)\b.*\b(rn|nurse)|nurse.*ratio/i], none: [/acuity|score/i],
  },
  {
    key: 'Readmission Risk', domains: ['Readmissions'],
    units: { fraction: { label: 'Fraction (0 to 1)', scale: 1 }, percent: { label: 'Percent (0 to 100)', scale: 0.01 } },
    all: [/readmi/i], none: [/score|prevention/i],
  },
  {
    key: 'Discharges Pending', domains: ['Discharge', 'Care Coordination'], units: null,
    all: [/discharg/i, /pending|awaiting|waiting|delayed|ready/i],
  },
];

// ---------- helpers ----------
const norm = (s: string) => s.trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtNum = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3))));

/** Short, stable key for a set of things (FNV-1a). */
export function hashKey(parts: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Typical time between readings, or null when there are too few to tell. */
export function typicalGap(readings: StewardReading[]): number | null {
  const ts = readings.map((r) => Date.parse(r.timestamp)).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < ts.length; i++) if (ts[i] > ts[i - 1]) gaps.push(ts[i] - ts[i - 1]);
  return gaps.length >= 2 ? median(gaps) : null;
}

function cadenceLabel(gap: number | null) {
  if (gap === null) return null;
  if (gap <= 2 * HOUR) return 'hourly';
  if (gap <= 36 * HOUR) return 'daily';
  if (gap <= 10 * DAY) return 'weekly';
  return `about every ${Math.round(gap / DAY)} days`;
}

/** The unit a metric is recorded in, from its unit field, else its name. */
export function unitKind(unit: string | null, name: string): UnitKind | null {
  const u = (unit ?? '').trim().toLowerCase();
  if (u) {
    if (/^(min|mins|minute|minutes)$/.test(u)) return 'minutes';
    if (/^(h|hr|hrs|hour|hours)$/.test(u)) return 'hours';
    if (/^(d|day|days)$/.test(u)) return 'days';
    if (/^(%|percent|percentage|pct)$/.test(u)) return 'percent';
    if (/^(fraction|probability|proportion)$/.test(u)) return 'fraction';
    return null;
  }
  const n = name.toLowerCase();
  if (/\((min|mins|minutes?)\)|\bminutes\b|\bmins\b/.test(n)) return 'minutes';
  if (/\((h|hrs?|hours?)\)|\bhours\b/.test(n)) return 'hours';
  if (/\((d|days?)\)|\bdays\b/.test(n)) return 'days';
  if (/\(%\)|%|\bpercent/.test(n)) return 'percent';
  return null;
}

const UNIT_WORD: Record<UnitKind, string> = { minutes: 'minutes', hours: 'hours', days: 'days', percent: '%', fraction: 'fraction' };

const latestOf = (m: StewardMetric) =>
  m.recent.reduce((t, r) => Math.max(t, Date.parse(r.timestamp) || 0), 0) || null;

function listLines(lines: string[]) {
  const shown = lines.slice(0, LIST_MAX).map((l) => `• ${l}`);
  if (lines.length > LIST_MAX) shown.push(`• and ${lines.length - LIST_MAX} more`);
  return shown.join('\n');
}

// ---------- the review ----------
export function stewardReview(
  metrics: StewardMetric[],
  mappings: ExistingMapping[],
  sourceNames: Map<string, string>,
  nowMs: number,
): Finding[] {
  const findings: Finding[] = [];

  // 1. Stopped feeds.
  const silent: Array<{ m: StewardMetric; latest: number; gap: number | null }> = [];
  for (const m of metrics) {
    const latest = latestOf(m);
    if (!latest) continue;
    const gap = typicalGap(m.recent);
    const limit = gap === null ? UNKNOWN_CADENCE_SILENT_MS : Math.max(SILENT_GAPS * gap, MIN_SILENT_MS);
    if (nowMs - latest > limit) silent.push({ m, latest, gap });
  }
  if (silent.length) {
    silent.sort((a, b) => b.latest - a.latest);
    const newest = silent[0].latest;
    const lines = silent.map(({ m, latest, gap }) => {
      const days = Math.floor((nowMs - latest) / DAY);
      const cadence = cadenceLabel(gap);
      const source = m.data_source_id ? sourceNames.get(m.data_source_id) : null;
      return `${m.name}: last reading ${fmtDate(latest)} (${plural(days, 'day')} ago)${cadence ? `, normally ${cadence}` : ''}${source ? `, from ${source}` : ''}`;
    });
    const one = silent.length === 1;
    findings.push({
      kind: 'notice',
      title: one ? `${silent[0].m.name} stopped reporting` : `${silent.length} metrics stopped reporting`,
      description: `${one ? 'This metric has' : 'These metrics have'} gone quiet for much longer than usual:\n${listLines(lines)}\n\nCheck the data source or import that feeds ${one ? 'it' : 'them'}.`,
      rationale: 'Alerts, CPI scores and AI checks on these metrics use old data until the feed is fixed, so they can look fine when they are not.',
      priority: nowMs - newest <= 30 * DAY ? 'high' : 'medium',
      dedupe_key: `steward-silent:${hashKey(silent.map(({ m, latest }) => `${m.id}@${new Date(latest).toISOString().slice(0, 10)}`).sort())}`,
      subject_id: one ? silent[0].m.id : null,
      subject_table: 'metrics',
      payload: { metric_ids: silent.map(({ m }) => m.id), last_reading_at: silent.map(({ latest }) => new Date(latest).toISOString()) },
    });
  }

  // 2. Never reported.
  const empty = metrics.filter((m) =>
    !m.recent.length && (m.count ?? 0) === 0 &&
    (!m.created_at || nowMs - Date.parse(m.created_at) > EMPTY_GRACE_MS));
  if (empty.length) {
    const names = empty.map((m) => m.name).sort((a, b) => a.localeCompare(b));
    findings.push({
      kind: 'notice',
      title: empty.length === 1 ? `${empty[0].name} has never received data` : `${empty.length} metrics have never received data`,
      description: `No readings have ever arrived for:\n${listLines(names)}\n\nConnect a data source or import data for ${empty.length === 1 ? 'it' : 'them'}, or delete ${empty.length === 1 ? 'it' : 'those you don’t need'} so dashboards and the CPI don’t show empty measures.`,
      rationale: 'Empty metrics show as "No data" on dashboards and can never raise an alert.',
      priority: 'low',
      dedupe_key: `steward-empty:${hashKey(empty.map((m) => m.id).sort())}`,
      subject_id: empty.length === 1 ? empty[0].id : null,
      subject_table: 'metrics',
      payload: { metric_ids: empty.map((m) => m.id) },
    });
  }

  // 3. Unit mix-ups.
  const issues: Array<{ m: StewardMetric; code: string; text: string; serious: boolean }> = [];
  for (const m of metrics) {
    const values = m.recent.map((r) => Number(r.value)).filter(Number.isFinite);
    if (!values.length) continue;
    const kind = unitKind(m.unit, m.name);
    const typical = median(values.map(Math.abs));
    const target = m.target_value === null ? null : Number(m.target_value);
    if (values.length >= MIN_READINGS_FOR_UNITS && typical && target && target > 0) {
      const ratio = target / typical;
      if (ratio >= SCALE_RATIO || ratio <= 1 / SCALE_RATIO) {
        issues.push({
          m, code: 'target-scale', serious: true,
          text: `${m.name}: the target is ${fmtNum(target)} but readings are around ${fmtNum(typical)}. One of them is probably in a different unit (for example a fraction against a percent, or minutes against hours).`,
        });
        continue;
      }
    }
    if (kind === 'percent' && values.length >= MIN_READINGS_FOR_UNITS && values.every((v) => v >= 0 && v <= 1)) {
      issues.push({
        m, code: 'percent-fraction', serious: true,
        text: `${m.name}: recorded as a percent, but every reading is between 0 and 1, which looks like a fraction. A value of 0.5 would be read as 0.5% rather than 50%.`,
      });
      continue;
    }
    if (!(m.unit ?? '').trim() && kind) {
      issues.push({
        m, code: 'missing-unit', serious: false,
        text: `${m.name}: no unit is set, but the name says ${UNIT_WORD[kind]}. Setting it keeps charts, targets and the CPI conversion right.`,
      });
    }
  }
  if (issues.length) {
    const one = issues.length === 1;
    findings.push({
      kind: 'notice',
      title: one ? `Check the unit of ${issues[0].m.name}` : `${issues.length} metrics have unit problems`,
      description: `${listLines(issues.map((i) => i.text))}\n\nFix the unit or target in the metric's settings, or correct the import.`,
      rationale: 'A unit mix-up makes every comparison with the target wrong: alerts fire or stay silent for the wrong reason.',
      priority: issues.some((i) => i.serious) ? 'medium' : 'low',
      dedupe_key: `steward-units:${hashKey(issues.map((i) => `${i.m.id}:${i.code}`).sort())}`,
      subject_id: one ? issues[0].m.id : null,
      subject_table: 'metrics',
      payload: { issues: issues.map((i) => ({ metric_id: i.m.id, code: i.code })) },
    });
  }

  // 4. CPI data sources.
  findings.push(...proposeCpiMappings(metrics, mappings, nowMs));
  return findings;
}

/** For each CPI input without data, the best metric that measures the same thing. */
export function proposeCpiMappings(metrics: StewardMetric[], mappings: ExistingMapping[], nowMs: number): Finding[] {
  const out: Finding[] = [];
  const mappedInputs = new Set(mappings.map((m) => norm(m.input_key)));
  const usedMetrics = new Set(mappings.map((m) => m.metric_id));
  const standardNames = new Set(STEWARD_CPI_INPUTS.map((i) => norm(i.key)));

  for (const input of STEWARD_CPI_INPUTS) {
    if (mappedInputs.has(norm(input.key))) continue;
    const exact = metrics.find((m) => norm(m.name) === norm(input.key));
    if (exact && exact.recent.length) continue; // already fed by name

    const candidates = metrics
      .filter((m) => m.recent.length && !usedMetrics.has(m.id) && !standardNames.has(norm(m.name)))
      .filter((m) => input.all.every((re) => re.test(m.name)) && !(input.none ?? []).some((re) => re.test(m.name)))
      .filter((m) => {
        // A score is never a raw CPI input; a percent only fits inputs that accept one.
        const u = (m.unit ?? '').trim().toLowerCase();
        return u !== 'score' && (u !== '%' || Boolean(input.units?.percent));
      });

    let best: { m: StewardMetric; scale: number; label: string | null; latest: number } | null = null;
    for (const m of candidates) {
      let scale = 1;
      let label: string | null = null;
      if (input.units) {
        let kind = unitKind(m.unit, m.name);
        if (!kind && input.units.fraction && input.units.percent) {
          // Probability inputs: tell a fraction from a percent by the values.
          const typical = median(m.recent.map((r) => Math.abs(Number(r.value))));
          kind = typical !== null && typical > 1 ? 'percent' : 'fraction';
        }
        const option = kind ? input.units[kind] : undefined;
        if (!option) continue; // can't tell the unit, so don't guess a scale
        scale = option.scale;
        label = option.label;
      }
      const latest = latestOf(m) ?? 0;
      if (!best || latest > best.latest || (latest === best.latest && m.recent.length > best.m.recent.length)) {
        best = { m, scale, label, latest };
      }
    }
    if (!best) continue;

    const { m, scale, label, latest } = best;
    const converts = scale !== 1;
    const scaleText = scale < 1 && Math.abs(1 / scale - Math.round(1 / scale)) < 1e-9 ? `1/${Math.round(1 / scale)}` : fmtNum(scale);
    const stale = nowMs - latest > 14 * DAY ? ` Its last reading was on ${fmtDate(latest)}, so the score will show old data until that feed resumes.` : '';
    out.push({
      kind: 'set_cpi_mapping',
      title: `Use “${m.name}” for the CPI’s ${input.key}`,
      description:
        `The CPI has no data for ${input.key}, which drives the ${input.domains.join(' and ')} score${input.domains.length > 1 ? 's' : ''}. ` +
        `“${m.name}” looks like the same measure${converts && label ? `, recorded in ${label.toLowerCase()}` : ''}. ` +
        `Approving makes it the data source for ${input.key}${converts ? `, converting its values with a scale of ${scaleText}` : ''}.${stale} ` +
        'You can change or remove it later from the CPI page’s data sources.',
      rationale: exact
        ? `The metric named “${exact.name}” has no readings, while “${m.name}” does.`
        : `No metric is named “${input.key}”, so the CPI shows “No data” for it today.`,
      priority: 'medium',
      dedupe_key: `steward-cpi:${norm(input.key).replace(/\s+/g, '-')}:${m.id}`,
      subject_id: m.id,
      subject_table: 'metrics',
      payload: { input_key: input.key, metric_id: m.id, metric_name: m.name, scale, unit_label: label },
    });
    usedMetrics.add(m.id);
  }
  return out;
}
