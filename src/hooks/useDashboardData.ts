import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { lowerIsBetter } from '../services/aiEngine';
import { metricHealthPct, summarizeHealth } from '../lib/metricHealth';
import { useAuth } from '../contexts/AuthContext';
import { readSmartConnectionResult } from '../services/oracleHealthSmart';
import { buildOraclePlatformMetrics } from '../services/oraclePlatformMetrics';

const ORACLE_PLATFORM_METRIC_NAMES = [
  'Oracle Sandbox Reachability',
  'Oracle Verified FHIR Resources',
];

export interface MetricTrendSeries {
  metricId: string;
  name: string;
  unit: string;
  /** NaN when the metric has no target. */
  targetValue: number;
  color: string;
  data: Array<{ date: string; value: number }>;
}

export interface KPIHealthItem {
  id: string;
  name: string;
  unit: string;
  currentValue: number;
  /** NaN when the metric has no target. */
  targetValue: number;
  trend: 'up' | 'down' | 'stable';
  trendPct: number;
  /** 0-100 attainment of the target, or null when there is no target or the better direction is unclear. */
  healthPct: number | null;
  /** From the metric name; null when unclear. */
  lowerIsBetter: boolean | null;
  status: 'on-track' | 'at-risk' | 'critical' | 'no-target';
  sparkline: number[];
  category: string;
  historyPoints: number;
  lastTimestamp: string;
  evidenceSummary: string;
  lineageSummary: string;
  provenanceSummary: string;
}

export interface DashboardStats {
  totalMetrics: number;
  activeAlerts: number;
  completedActions: number;
  avgMetricValue: number;
  /** How many metrics the health score covers (0 = nothing scoreable). */
  healthScoredCount: number;
  activeAnomalies: number;
  pendingRecommendations: number;
  completedForecasts: number;
  recentMetrics: Array<{
    id: string;
    name: string;
    value: number;
    timestamp: string;
    unit: string;
  }>;
  recentAlerts: Array<{
    id: string;
    title: string;
    severity: string;
    status: string;
    created_at: string;
  }>;
  metricTrendSeries: MetricTrendSeries[];
  kpiHealthGrid: KPIHealthItem[];
}

const SERIES_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444', '#06B6D4'];
const HEALTHCARE_PRIORITY = [
  'ED Wait Time',
  'Occupied Beds',
  'Available Beds',
  'Patients Per Nurse',
  'Readmission Risk',
  'Discharges Pending',
  'LOS Average Hours',
  'Critical Labs Unacknowledged',
];

function normalizeMetricName(name: string | null | undefined) {
  return (name || '').trim().toLowerCase();
}

function getPriorityIndex(name: string) {
  const idx = HEALTHCARE_PRIORITY.findIndex((metric) => normalizeMetricName(metric) === normalizeMetricName(name));
  return idx === -1 ? HEALTHCARE_PRIORITY.length + 100 : idx;
}

function isLegacyRiskMetric(name: string) {
  const normalized = normalizeMetricName(name);
  return normalized.includes('risk score') && !HEALTHCARE_PRIORITY.some((metric) => normalizeMetricName(metric) === normalized);
}

function isCompositeCpiRiskMetric(metric: { name?: string | null; category?: string | null }) {
  const normalizedName = normalizeMetricName(metric.name);
  const normalizedCategory = normalizeMetricName(metric.category);

  return (
    normalizedName.includes('risk score') ||
    normalizedCategory.includes('clinical') ||
    normalizedCategory.includes('readmission') ||
    normalizedCategory.includes('laboratory') ||
    normalizedCategory.includes('patient flow') ||
    normalizedCategory.includes('staffing')
  );
}

const getMetricHealthRatio = (name: string, current: number, target: number | null) => metricHealthPct(name, current, target);

export function useDashboardData() {
  const { user, organizationId } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    totalMetrics: 0,
    activeAlerts: 0,
    completedActions: 0,
    avgMetricValue: 0,
    healthScoredCount: 0,
    activeAnomalies: 0,
    pendingRecommendations: 0,
    completedForecasts: 0,
    recentMetrics: [],
    recentAlerts: [],
    metricTrendSeries: [],
    kpiHealthGrid: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchDashboardData = async () => {
    if (!organizationId) {
      setLoading(false);
      return;
    }

    try {
      // --- Counts ---
      const [
        { count: metricsCount },
        { count: alertsCount },
        { count: actionsCount },
        { count: anomaliesCount },
        { count: pendingRecsCount },
        { count: forecastsCount },
      ] = await Promise.all([
        supabase.from('metrics').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId),
        supabase.from('alerts').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId).not('status', 'in', '(resolved,dismissed)'),
        supabase.from('action_items').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId).eq('status', 'completed'),
        supabase.from('anomalies').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId).eq('status', 'active'),
        supabase.from('recommendations').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId).eq('status', 'pending'),
        supabase.from('forecasts').select('*', { count: 'exact', head: true }).eq('organization_id', organizationId).eq('status', 'completed'),
      ]);

      // --- Avg metric value ---
      const { data: metricsWithData } = await supabase
        .from('metrics')
        .select('id, name, unit, target_value, current_value, category')
        .eq('organization_id', organizationId);
      const oracleConnection = readSmartConnectionResult();
      const hasPersistedOracleMetrics = (metricsWithData || []).some((metric: any) =>
        ORACLE_PLATFORM_METRIC_NAMES.includes(metric.name)
      );
      const oraclePlatformMetrics =
        oracleConnection && !hasPersistedOracleMetrics
          ? buildOraclePlatformMetrics(oracleConnection)
          : [];

      const metricTrendSeries: MetricTrendSeries[] = [];
      const kpiHealthGrid: KPIHealthItem[] = [];
      const recentMetrics: DashboardStats['recentMetrics'] = [];
      let avgValue = 0;
      let healthScoredCount = 0;

      if (metricsWithData && metricsWithData.length > 0) {
        const prioritizedMetrics = [...metricsWithData].sort((a: any, b: any) => {
          const priorityDiff = getPriorityIndex(a.name) - getPriorityIndex(b.name);
          if (priorityDiff !== 0) return priorityDiff;
          return a.name.localeCompare(b.name);
        });
        const metricPointsById = new Map<string, Array<{ id: string; value: number; timestamp: string; source?: string }>>();

        await Promise.all(
          prioritizedMetrics.map(async (metric: any) => {
            const { data: metricRows } = await supabase
              .from('metric_data')
              .select('id, metric_id, value, timestamp, source')
              .eq('metric_id', metric.id)
              .order('timestamp', { ascending: false })
              .limit(180);

            metricPointsById.set(
              metric.id,
              (metricRows || []).map((row: any) => ({
                id: row.id,
                value: Number(row.value) || 0,
                timestamp: row.timestamp,
                source: row.source || undefined,
              }))
            );
          })
        );

        const recentMetricEntries = prioritizedMetrics
          .flatMap((metric: any) =>
            (metricPointsById.get(metric.id) || []).slice(0, 1).map((point) => ({
              id: point.id,
              name: metric.name,
              value: point.value,
              timestamp: point.timestamp,
              unit: metric.unit || '',
              priority: getPriorityIndex(metric.name),
            }))
          )
          .sort((a, b) => {
            const timeDiff = new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
            if (timeDiff !== 0) return timeDiff;
            return a.priority - b.priority;
          })
          .slice(0, 5);

        recentMetrics.push(
          ...recentMetricEntries.map(({ priority: _priority, ...metric }) => metric)
        );

        const rankedMetricsForDisplay = prioritizedMetrics
          .map((metric: any) => {
            const rawPoints = metricPointsById.get(metric.id) || [];
            const sortedPoints = [...rawPoints]
              .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
              .slice(-120);

            const byDate: Record<string, number> = {};
            sortedPoints.forEach((point: any) => {
              const date = new Date(point.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
              byDate[date] = point.value;
            });
            const dedupedCount = Object.keys(byDate).length;
            const latestTimestamp = sortedPoints[sortedPoints.length - 1]?.timestamp || '';

            return {
              metric,
              points: sortedPoints,
              dedupedCount,
              latestTimestamp,
              priorityIndex: getPriorityIndex(metric.name),
              isHealthcarePriority: getPriorityIndex(metric.name) < HEALTHCARE_PRIORITY.length,
              isLegacyRisk: isLegacyRiskMetric(metric.name),
            };
          })
          .sort((a, b) => {
            const aUsable = a.dedupedCount >= 2 ? 1 : 0;
            const bUsable = b.dedupedCount >= 2 ? 1 : 0;
            if (aUsable !== bUsable) return bUsable - aUsable;

            if (a.isHealthcarePriority !== b.isHealthcarePriority) {
              return a.isHealthcarePriority ? -1 : 1;
            }

            if (a.isLegacyRisk !== b.isLegacyRisk) {
              return a.isLegacyRisk ? 1 : -1;
            }

            const timeDiff = new Date(b.latestTimestamp || 0).getTime() - new Date(a.latestTimestamp || 0).getTime();
            if (timeDiff !== 0) return timeDiff;

            if (a.priorityIndex !== b.priorityIndex) return a.priorityIndex - b.priorityIndex;
            return a.metric.name.localeCompare(b.metric.name);
          });

        const usableOperationalMetrics = rankedMetricsForDisplay.filter(
          (entry) => entry.isHealthcarePriority && entry.dedupedCount >= 2
        );

        const usableNonLegacyMetrics = rankedMetricsForDisplay.filter(
          (entry) => !entry.isLegacyRisk && entry.dedupedCount >= 2
        );

        const usableNonCpiCompositeMetrics = rankedMetricsForDisplay.filter(
          (entry) => !isCompositeCpiRiskMetric(entry.metric) && entry.dedupedCount >= 2
        );

        const metricsForDashboard =
          usableOperationalMetrics.length > 0
            ? usableOperationalMetrics
            : usableNonCpiCompositeMetrics.length > 0
              ? usableNonCpiCompositeMetrics
            : usableNonLegacyMetrics.length > 0
              ? usableNonLegacyMetrics
              : rankedMetricsForDisplay.filter((entry) => entry.dedupedCount >= 2);

        await Promise.all(
          metricsForDashboard.slice(0, 8).map(async ({ metric, points }, idx: number) => {

            if (!points || points.length < 2) return;

            // Deduplicate by date (take last value per day)
            const byDate: Record<string, number> = {};
            points.forEach((p: any) => {
              const date = new Date(p.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
              byDate[date] = p.value;
            });
            const dedupedData = Object.entries(byDate).map(([date, value]) => ({ date, value }));

            if (dedupedData.length < 2) return;

            const values = dedupedData.map(d => d.value);
            const currentValue = values[values.length - 1];
            const prevValue = values[values.length - 2];
            const firstValue = values[0];
            const trendPct = firstValue !== 0 ? ((currentValue - firstValue) / Math.abs(firstValue)) * 100 : 0;
            const trend: 'up' | 'down' | 'stable' = Math.abs(trendPct) < 1 ? 'stable' : trendPct > 0 ? 'up' : 'down';
            const target = metric.target_value !== null && metric.target_value !== undefined && Number(metric.target_value) !== 0
              ? Number(metric.target_value)
              : null;
            const pctOfTarget = getMetricHealthRatio(metric.name, currentValue, target);
            const status: KPIHealthItem['status'] = pctOfTarget === null ? 'no-target' : pctOfTarget >= 90 ? 'on-track' : pctOfTarget >= 70 ? 'at-risk' : 'critical';

            // Only add to trend series if idx < 4
            if (idx < 4) {
              metricTrendSeries.push({
                metricId: metric.id,
                name: metric.name,
                unit: metric.unit || '',
                targetValue: target ?? NaN,
                color: SERIES_COLORS[idx % SERIES_COLORS.length],
                data: dedupedData,
              });
            }

            const latestProvenance = points[points.length - 1]?.source
              ? String(points[points.length - 1].source)
              : '';
            kpiHealthGrid.push({
              id: metric.id,
              name: metric.name,
              unit: metric.unit || '',
              currentValue,
              targetValue: target ?? NaN,
              trend,
              trendPct,
              healthPct: pctOfTarget,
              lowerIsBetter: lowerIsBetter(metric.name),
              status,
              sparkline: values.slice(-8),
              category: metric.category || 'General',
              historyPoints: points.length,
              lastTimestamp: points[points.length - 1]?.timestamp || '',
              evidenceSummary: `${points.length} recent points across ${dedupedData.length} tracked intervals`,
              lineageSummary: metric.category
                ? `Metric history from ${metric.category} KPI tracking`
                : 'Metric history from live SigmaSense tracking',
              provenanceSummary: latestProvenance
                ? latestProvenance
                    .replace('etl:', '')
                    .replace(/:source:[^:]+/, '')
                    .replace(':mapping:', ' · mapping ')
                    .replace(':run:', ' · run ')
                    .replace('pipeline:', 'pipeline ')
                : 'Legacy or manual provenance',
            });
          })
        );

        // Health covers every metric with a target, not just the ones charted above.
        const health = summarizeHealth(
          metricsWithData.map((metric: any) => ({ name: metric.name, current: metric.current_value, target: metric.target_value })),
        );
        avgValue = health.pct ?? 0;
        healthScoredCount = health.count;
      }

      if (oraclePlatformMetrics.length > 0) {
        if (recentMetrics.length < 5) {
          recentMetrics.unshift(
            ...oraclePlatformMetrics.slice(0, 2).map((metric) => ({
              id: metric.id,
              name: metric.name,
              value: metric.currentValue,
              timestamp: metric.timestamp,
              unit: metric.unit,
            }))
          );
        }

        if (kpiHealthGrid.length === 0) {
          kpiHealthGrid.push(
            ...oraclePlatformMetrics.map((metric) => {
              const ratio = metric.targetValue > 0 ? (metric.currentValue / metric.targetValue) * 100 : 0;
              return {
                id: metric.id,
                name: metric.name,
                unit: metric.unit,
                currentValue: metric.currentValue,
                targetValue: metric.targetValue,
                trend: 'stable' as const,
                trendPct: 0,
                healthPct: metric.targetValue > 0 ? Math.min(100, ratio) : null,
                lowerIsBetter: lowerIsBetter(metric.name),
                status: (metric.targetValue > 0 ? (ratio >= 90 ? 'on-track' : ratio >= 70 ? 'at-risk' : 'critical') : 'no-target') as KPIHealthItem['status'],
                sparkline: [metric.currentValue],
                category: metric.category,
                historyPoints: 1,
                lastTimestamp: metric.timestamp,
                evidenceSummary: metric.evidenceSummary,
                lineageSummary: metric.lineageSummary,
                provenanceSummary: metric.provenanceSummary,
              };
            })
          );
        }

        if (avgValue === 0) {
          avgValue = Math.round(
            oraclePlatformMetrics.reduce((sum, metric) => {
              const ratio = metric.targetValue > 0 ? (metric.currentValue / metric.targetValue) * 100 : 0;
              return sum + Math.min(100, Math.max(0, ratio));
            }, 0) / oraclePlatformMetrics.length
          );
        }
      }

      // --- Recent alerts ---
      const { data: recentAlertsData } = await supabase
        .from('alerts')
        .select('id, title, severity, status, created_at')
        .eq('organization_id', organizationId)
        .not('status', 'in', '(resolved,dismissed)')
        .order('created_at', { ascending: false })
        .limit(5);

      setStats({
        totalMetrics: (metricsCount || 0) + oraclePlatformMetrics.length,
        activeAlerts: alertsCount || 0,
        completedActions: actionsCount || 0,
        avgMetricValue: avgValue,
        healthScoredCount,
        activeAnomalies: anomaliesCount || 0,
        pendingRecommendations: pendingRecsCount || 0,
        completedForecasts: forecastsCount || 0,
        recentMetrics,
        recentAlerts: recentAlertsData || [],
        metricTrendSeries,
        kpiHealthGrid,
      });

      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();

    if (!organizationId) return;

    const metricDataChannel = supabase
      .channel('metric_data_changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'metric_data', filter: `organization_id=eq.${organizationId}` }, () => fetchDashboardData())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'metric_data', filter: `organization_id=eq.${organizationId}` }, () => fetchDashboardData())
      .subscribe((status) => {
        setIsRealtimeConnected(status === 'SUBSCRIBED');
      });

    const alertsChannel = supabase
      .channel('alerts_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts', filter: `organization_id=eq.${organizationId}` }, () => fetchDashboardData())
      .subscribe();

    const actionsChannel = supabase
      .channel('actions_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'action_items', filter: `organization_id=eq.${organizationId}` }, () => fetchDashboardData())
      .subscribe();

    return () => {
      supabase.removeChannel(metricDataChannel);
      supabase.removeChannel(alertsChannel);
      supabase.removeChannel(actionsChannel);
      setIsRealtimeConnected(false);
    };
  }, [organizationId]);

  useEffect(() => {
    const refreshOracleSignals = () => {
      fetchDashboardData();
    };

    window.addEventListener('focus', refreshOracleSignals);
    window.addEventListener('storage', refreshOracleSignals);

    return () => {
      window.removeEventListener('focus', refreshOracleSignals);
      window.removeEventListener('storage', refreshOracleSignals);
    };
  }, [organizationId]);

  return {
    stats,
    loading,
    error,
    refetch: fetchDashboardData,
    isRealtimeConnected,
    lastUpdated,
  };
}
