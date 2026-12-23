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
