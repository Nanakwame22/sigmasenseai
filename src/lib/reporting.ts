import { imrLimits, nelsonRules } from '../services/sixSigma';
import { lowerIsBetter } from '../services/aiEngine';

export interface Reading { value: number; timestamp: string }
type Freshness = { last_at: string; is_stale: boolean };

export function validReading(row: { value: unknown; timestamp: string }, now = Date.now()) {
  const value = row.value;
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
    && Number.isFinite(Number(value)) && Date.parse(row.timestamp) <= now;
}

// Both queries must describe the same latest observation before we score it.
export function currentReading(point?: Reading, status?: Freshness) {
  return point && validReading(point) && status?.is_stale === false
    && Date.parse(point.timestamp) === Date.parse(status.last_at) ? point.value : null;
}

export function coverage(total: number, status: Record<string, Freshness> | undefined, latest: Map<string, Reading>) {
  if (!status || latest.size > total) return 'Coverage unavailable';
  let current = 0;
  let overdue = 0;
  let unknown = 0;
  const ids = new Set([...Object.keys(status), ...latest.keys()]);
  if (ids.size > total) return 'Coverage unavailable';
  for (const id of ids) {
    if (status[id]?.is_stale) overdue++;
    else if (currentReading(latest.get(id), status[id]) !== null) current++;
    else unknown++;
  }
  const counts = [`${current} within update window`, `${overdue} overdue`, `${total - ids.size} awaiting readings`];
  if (unknown) counts.push(`${unknown} unverified`);
  return counts.join(' · ');
}

// Require a full baseline before interpreting run rules or suggesting limits.
export const baselineSize = 20;
export function controlReport(points: Reading[], status: Freshness | undefined, name: string, target: number | null) {
  const last = points[points.length - 1];
  const unavailable = (reason: string) => ({ reason, limits: null, signals: null, comparison: null });
  if (!last) return unavailable('No valid readings yet. Add dated readings to start monitoring.');
  if (status?.is_stale) return unavailable('Readings are overdue. Update this metric before assessing performance.');
  if (currentReading(last, status) === null) return unavailable('Freshness unverified. Refresh the data before assessing performance.');
  if (points.length < baselineSize) return unavailable(`Only ${points.length} of ${baselineSize} baseline readings available. Collect more readings to estimate control limits.`);
  const values = points.map(p => p.value);
  const limits = imrLimits(values);
  if (!(limits.sigmaWithin > 0) || !Number.isFinite(limits.sigmaWithin)) {
    return unavailable('No measurable variation. Check the source and measurement precision before interpreting control limits.');
  }
  const signals = new Set(nelsonRules(values, limits.center, limits.sigmaWithin).map(v => v.index)).size;
  const lower = lowerIsBetter(name);
  const comparison = target === null || !Number.isFinite(target) || target === 0 ? 'No target set'
    : lower === null ? 'Target direction unknown'
    : (lower ? last.value <= target : last.value >= target) ? 'Meeting target' : 'Outside target';
  return { reason: null, limits, signals, comparison };
}
