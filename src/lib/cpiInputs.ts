// The eight inputs the CPI page scores its domains from, and how an
// organization's own metrics are matched to them.
//
// A metric feeds an input when an admin mapped it (cpi_input_mappings), or,
// with no mapping, when it has the input's exact standard name. A mapping can
// carry a scale that converts the metric's unit into the input's unit, for
// example a length of stay recorded in minutes into hours (1/60).

export type CPIInputKey =
  | 'ED Wait Time'
  | 'Available Beds'
  | 'Occupied Beds'
  | 'Patients Per Nurse'
  | 'Readmission Risk'
  | 'Discharges Pending'
  | 'LOS Average Hours'
  | 'Critical Labs Unacknowledged';

export interface CPIUnitOption {
  label: string;
  /** Multiply the metric's values by this to get the input's unit. */
  scale: number;
}

export interface CPIInputDef {
  key: CPIInputKey;
  /** Domains whose score this input drives. */
  domains: string[];
  description: string;
  /** Unit the CPI calculation expects. */
  unit: string;
  /** Default target when the metric has none (in `unit`). */
  defaultTarget: number;
  units: CPIUnitOption[];
}

const one = (label: string): CPIUnitOption[] => [{ label, scale: 1 }];

export const CPI_INPUTS: CPIInputDef[] = [
  {
    key: 'ED Wait Time',
    domains: ['Emergency Department'],
    description: 'Average time from arrival to being seen in the ED.',
    unit: 'minutes',
    defaultTarget: 30,
    units: [{ label: 'Minutes', scale: 1 }, { label: 'Hours', scale: 60 }],
  },
  {
    key: 'LOS Average Hours',
    domains: ['Inpatient Flow'],
    description: 'Average length of stay.',
    unit: 'hours',
    defaultTarget: 24,
    units: [{ label: 'Hours', scale: 1 }, { label: 'Minutes', scale: 1 / 60 }, { label: 'Days', scale: 24 }],
  },
  {
    key: 'Available Beds',
    domains: ['Bed Management'],
    description: 'Staffed beds free right now.',
    unit: 'beds',
    defaultTarget: 10,
    units: one('Beds'),
  },
  {
    key: 'Occupied Beds',
    domains: ['Emergency Department', 'Bed Management'],
    description: 'Beds in use right now (used for context, not the score).',
    unit: 'beds',
    defaultTarget: 0,
    units: one('Beds'),
  },
  {
    key: 'Critical Labs Unacknowledged',
    domains: ['Laboratory'],
    description: 'Critical lab results nobody has acknowledged yet.',
    unit: 'count',
    defaultTarget: 0,
    units: one('Count'),
  },
  {
    key: 'Patients Per Nurse',
    domains: ['Staffing'],
    description: 'Patients assigned to each nurse on shift.',
    unit: 'ratio',
    defaultTarget: 4,
    units: one('Patients per nurse'),
  },
  {
    key: 'Readmission Risk',
    domains: ['Readmissions'],
    description: 'Share of patients expected back within 30 days.',
    unit: 'probability',
    defaultTarget: 0.12,
    units: [{ label: 'Fraction (0 to 1)', scale: 1 }, { label: 'Percent (0 to 100)', scale: 0.01 }],
  },
  {
    key: 'Discharges Pending',
    domains: ['Discharge', 'Care Coordination'],
    description: 'Patients ready to leave whose discharge is not complete.',
    unit: 'count',
    defaultTarget: 5,
    units: one('Patients'),
  },
];

export const CPI_INPUT_KEYS = CPI_INPUTS.map(i => i.key);

export interface CPIMapping {
  input_key: string;
  metric_id: string;
  scale: number;
}

export interface InputMetric {
  id: string;
  name: string;
  unit: string | null;
  current_value: number | null;
  target_value: number | null;
  data_source_id?: string | null;
}

export interface InputPoint {
  metric_id: string;
  value: number;
  timestamp: string;
  source?: string | null;
}

const norm = (s: string) => s.trim().toLowerCase();
const scaled = (v: number | null, scale: number) => (v === null || v === undefined ? null : Number(v) * scale);

/**
 * Turns an organization's metrics and readings into the inputs the CPI
 * calculation reads by name. Mapped metrics are copied under the input's
 * name, in the input's unit (values, target and readings scaled), with an id
 * of their own so the same metric can never mix scaled and unscaled readings.
 * A mapping replaces any metric that happens to have the standard name. A
 * target of 0 or less means "no target set" and becomes the input's default.
 */
export function resolveCPIInputs(metrics: InputMetric[], points: InputPoint[], mappings: CPIMapping[]) {
  const byId = new Map(metrics.map(m => [m.id, m]));
  const mapped = new Map<string, CPIMapping>();
  for (const m of mappings) {
    if (CPI_INPUT_KEYS.includes(m.input_key as CPIInputKey) && byId.has(m.metric_id)) mapped.set(norm(m.input_key), m);
  }

  const outMetrics: InputMetric[] = [];
  const outPoints: InputPoint[] = [];
  const sources = new Map<CPIInputKey, { metricId: string; metricName: string; via: 'mapping' | 'name' }>();

  for (const def of CPI_INPUTS) {
    const mapping = mapped.get(norm(def.key));
    const metric = mapping ? byId.get(mapping.metric_id) : metrics.find(m => norm(m.name) === norm(def.key));
    if (!metric) continue;
    const scale = mapping ? Number(mapping.scale) || 1 : 1;
    const id = mapping ? `${metric.id}::${def.key}` : metric.id;
    const target = metric.target_value !== null && Number(metric.target_value) > 0 ? Number(metric.target_value) * scale : def.defaultTarget;
    outMetrics.push({
      ...metric,
      id,
      name: def.key,
      unit: mapping ? def.unit : metric.unit ?? def.unit,
      current_value: scaled(metric.current_value, scale),
      target_value: target,
    });
    for (const p of points) {
      if (p.metric_id === metric.id) outPoints.push({ ...p, metric_id: id, value: Number(p.value) * scale });
    }
    sources.set(def.key, { metricId: metric.id, metricName: metric.name, via: mapping ? 'mapping' : 'name' });
  }

  return { metrics: outMetrics, points: outPoints, sources };
}
