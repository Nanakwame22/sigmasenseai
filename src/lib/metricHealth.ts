import { lowerIsBetter } from '../services/aiEngine';

/**
 * How well a metric meets its target, 0-100. Returns null when there is no
 * real target (0 is the placeholder older imports wrote) or when the better
 * direction is unclear from the metric's name, so it is left out of scores
 * rather than guessed.
 */
export function metricHealthPct(name: string, current: number | null | undefined, target: number | null | undefined): number | null {
  if (current === null || current === undefined || !Number.isFinite(Number(current))) return null;
  if (target === null || target === undefined || !Number.isFinite(Number(target)) || Number(target) === 0) return null;
  const lower = lowerIsBetter(name);
  if (lower === null) return null;
  const c = Number(current);
  const t = Number(target);
  if (lower) {
    if (c <= t) return 100;
    return Math.max(0, 100 - ((c - t) / Math.abs(t)) * 100);
  }
  return Math.max(0, Math.min(100, (c / t) * 100));
}

/**
 * The organization's health score: the average of metricHealthPct across
 * every metric that has a real target and a clear better direction. Each
 * metric name counts once, so a metric mirrored into another table (CPI risk
 * scores live in both metrics and kpis) is not double-counted. The dashboard
 * and AIM both use this, so they always show the same number.
 */
export function summarizeHealth(
  items: Array<{ name: string | null | undefined; current: number | null | undefined; target: number | null | undefined }>,
): { pct: number | null; count: number } {
  const byName = new Map<string, number>();
  for (const item of items) {
    const key = (item.name ?? '').trim().toLowerCase();
    if (!key || byName.has(key)) continue;
    const pct = metricHealthPct(item.name ?? '', item.current, item.target);
    if (pct !== null) byName.set(key, pct);
  }
  const values = [...byName.values()];
  if (values.length === 0) return { pct: null, count: 0 };
  return { pct: values.reduce((a, b) => a + b, 0) / values.length, count: values.length };
}
