import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

/** From public.ss_data_freshness: how current the workspace's metric data is. */
export interface DataFreshness {
  checked_at: string;
  /** Metrics that have at least one reading (sample data excluded). */
  metrics_with_data: number;
  /** Of those, how many are overdue for their next reading. */
  stale_count: number;
  newest_at: string | null;
  stale_examples: Array<{ name: string; last_at: string }>;
  /** Per metric id, including sample metrics. */
  metrics: Record<string, { last_at: string; cadence_seconds: number | null; is_stale: boolean }>;
}

export function useDataFreshness() {
  const { organizationId } = useAuth();
  const [freshness, setFreshness] = useState<DataFreshness | null>(null);

  const refresh = useCallback(async () => {
    if (!organizationId) return;
    const { data, error } = await supabase.rpc('ss_data_freshness', { p_org: organizationId });
    if (!error && data) setFreshness(data as DataFreshness);
  }, [organizationId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { freshness, refresh };
}

const DAY = 86_400_000;

/** "3 hours ago", "264 days ago". */
export function timeAgo(iso: string, now = Date.now()) {
  const ms = Math.max(0, now - new Date(iso).getTime());
  const mins = Math.round(ms / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(ms / DAY);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** "2 Apr" this year, "2 Apr 2025" otherwise. */
export function shortDate(iso: string) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "every hour", "every day", "about every 3 days". */
export function cadenceLabel(seconds: number | null | undefined) {
  if (!seconds) return null;
  const h = seconds / 3600;
  if (h <= 1.1) return 'every hour';
  if (h < 23) return `about every ${Math.round(h)} hours`;
  const d = h / 24;
  if (d <= 1.1) return 'every day';
  if (d >= 6.5 && d <= 7.5) return 'every week';
  return `about every ${Math.round(d)} days`;
}
