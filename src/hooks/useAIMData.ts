import { useState, useEffect, useCallback } from 'react';
import { isMeasuredAccuracy } from '../services/forecasting';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { summarizeAIMAlerts, dedupeAIMAlerts } from '../services/aimAlertSummary';
import { summarizeAIMTrackedWorkRecords } from '../services/aimTrackedWorkSummary';
import { readSmartConnectionResult } from '../services/oracleHealthSmart';
import { ORACLE_SANDBOX_SOURCE_NAME } from '../services/oracleIngestionBridge';
import {
  buildAIMEvidenceContract,
  getAIMDecisionReadiness,
  type IntelligenceReadiness,
} from '../services/intelligenceContract';
import {
  buildAIMIntelligenceHealth,
  type IntelligenceHealthSummary,
} from '../services/intelligenceObservability';

interface AIMStats {
  dataSourcesCount: number;
  lastRefreshTime: Date | null;
  recommendationsCount: number;
  actionCenterCount: number;
  predictiveAlertsCount: number;
  predictiveAlertsNewCount: number;
  aiConfidence: number;
  evidenceCoverage: number;
  evidenceSignals: number;
  decisionReadiness: IntelligenceReadiness;
  predictedImpact: number;
  alertLeadTime: number;
  intelligenceHealth: IntelligenceHealthSummary;
  loading: boolean;
  error: string | null;
  // real-time pulse flags — flip true briefly when a new item arrives
  recommendationsPulse: boolean;
  alertsPulse: boolean;
  actionPulse: boolean;
}

export const useAIMData = () => {
  const { user, organization } = useAuth();
  const [stats, setStats] = useState<AIMStats>({
    dataSourcesCount: 0,
    lastRefreshTime: null,
    recommendationsCount: 0,
    actionCenterCount: 0,
    predictiveAlertsCount: 0,
    predictiveAlertsNewCount: 0,
    aiConfidence: 0,
    evidenceCoverage: 0,
    evidenceSignals: 0,
    decisionReadiness: 'Monitor only',
    predictedImpact: 0,
    alertLeadTime: 0,
    intelligenceHealth: {
      severity: 'Healthy',
      score: 92,
      headline: 'AIM intelligence health is stable',
      note: 'Live telemetry, action linkage, and verification loops are healthy enough for continued decision support.',
      issues: [],
    },
    loading: true,
    error: null,
    recommendationsPulse: false,
    alertsPulse: false,
    actionPulse: false,
  });

  const triggerPulse = useCallback((key: 'recommendationsPulse' | 'alertsPulse' | 'actionPulse') => {
    setStats(prev => ({ ...prev, [key]: true }));
    setTimeout(() => setStats(prev => ({ ...prev, [key]: false })), 1500);
  }, []);

  const fetchAIMStats = useCallback(async (orgId: string) => {
    try {
      setStats(prev => ({ ...prev, loading: true, error: null }));
      const oracleConnection = readSmartConnectionResult();

      const [
        { data: dataSourcesData },
        { data: latestMetricData },
        { count: recommendationsCount },
        { data: actionItemsData },
        { data: dmaicProjectsData },
        { data: kaizenItemsData },
        { data: recommendationsData },
        { data: impactRecommendations },
        { data: projectSavings },
        { data: alertsData },
        { data: forecastAccuracies },
      ] = await Promise.all([
        supabase
          .from('data_sources')
          .select('id, name')
          .eq('organization_id', orgId)
          .eq('status', 'active'),
        supabase
          .from('metric_data')
          .select('timestamp')
          .eq('organization_id', orgId)
          .order('timestamp', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('recommendations')
          .select('*', { count: 'exact', head: true })
          .eq('organization_id', orgId)
          .in('status', ['pending', 'in_progress']),
        supabase
          .from('action_items')
          .select('id, status, impact_score, progress, due_date, tags')
          .eq('organization_id', orgId),
        supabase
          .from('dmaic_projects')
          .select('id, status, expected_savings')
          .eq('organization_id', orgId),
        supabase
          .from('kaizen_items')
          .select('id, status, estimated_savings')
          .eq('organization_id', orgId),
        supabase
          .from('recommendations')
          .select('id, status, confidence_score, source_data')
          .eq('organization_id', orgId)
          .in('status', ['pending', 'in_progress', 'completed']),
        supabase
          .from('recommendations')
          .select('impact_score')
          .eq('organization_id', orgId)
          .in('status', ['pending', 'in_progress']),
        supabase
          .from('dmaic_projects')
          .select('expected_savings')
          .eq('organization_id', orgId)
          .in('status', ['active', 'in_progress']),
        supabase
          .from('alerts')
          .select('id, metric_id, title, description, severity, alert_type, status, category, actions, confidence, days_until, created_at')
          .eq('organization_id', orgId)
          .in('status', ['new', 'acknowledged', 'resolved', 'dismissed', 'snoozed']),
        supabase
          .from('forecasts')
          .select('accuracy_metrics')
          .eq('organization_id', orgId)
          .order('created_at', { ascending: false })
          .limit(12),
      ]);

      const trackedWorkSummary = summarizeAIMTrackedWorkRecords({
        actionItems: actionItemsData || [],
        dmaicProjects: dmaicProjectsData || [],
        kaizenItems: kaizenItemsData || [],
      });

      const avgRecommendationConfidence =
        recommendationsData && recommendationsData.length > 0
          ? recommendationsData.reduce((sum, r) => sum + (r.confidence_score || 0), 0) /
            recommendationsData.length
          : 0;

      // Only forecasts tested on held-back readings count (100 − MAPE); older
      // forecasts stored accuracy figures that were never measured.
      const measuredForecastAccuracy = (forecastAccuracies || [])
        .map((forecast: any) => forecast.accuracy_metrics)
        .filter((m: any) => isMeasuredAccuracy(m) && m.mape !== null)
        .map((m: any) => Math.max(0, 100 - Number(m.mape)));
      const avgForecastConfidence = measuredForecastAccuracy.length > 0
        ? measuredForecastAccuracy.reduce((sum: number, v: number) => sum + v, 0) / measuredForecastAccuracy.length
        : 0;

      const avgConfidence = avgRecommendationConfidence || avgForecastConfidence || 0;

      // Recorded project savings only. Recommendation impact scores are 0-10
      // ratings, not money, so they are not converted to dollars.
      void impactRecommendations;
      const projectsImpact =
        projectSavings?.reduce((sum, p) => sum + (p.expected_savings || 0), 0) || 0;
      const totalPredictedImpact = projectsImpact;

      const alertSummary = summarizeAIMAlerts((alertsData as any[]) || []);
      const groupedAlerts = dedupeAIMAlerts((alertsData as any[]) || []);
      const activeLeadWindowAlerts = groupedAlerts.filter(
        (alert) =>
          alert.status !== 'resolved' &&
          alert.status !== 'dismissed' &&
          typeof alert.days_until === 'number' &&
          Number.isFinite(alert.days_until)
      );

      const avgLeadTime =
        activeLeadWindowAlerts.length > 0
          ? activeLeadWindowAlerts.reduce((sum, a) => sum + (a.days_until || 0), 0) / activeLeadWindowAlerts.length
          : 0;

      const latestSignalTimestamp = latestMetricData?.timestamp || oracleConnection?.connectedAt || null;
      const hasFreshMetrics = Boolean(latestSignalTimestamp);
      const hasPersistedOracleSource = (dataSourcesData || []).some(
        (source: any) => source.name === ORACLE_SANDBOX_SOURCE_NAME
      );
      const platformDataSourceCount =
        (dataSourcesData?.length || 0) + (oracleConnection && !hasPersistedOracleSource ? 1 : 0);
      const liveSignalCount = [
        platformDataSourceCount > 0,
        hasFreshMetrics,
        (recommendationsCount || 0) > 0,
        trackedWorkSummary.total > 0,
        alertSummary.active > 0,
      ].filter(Boolean).length;

      const evidenceCoverage = Math.round((liveSignalCount / 5) * 100);
      const freshnessAgeHours = latestSignalTimestamp
        ? (Date.now() - new Date(latestSignalTimestamp).getTime()) / 3600000
        : Number.POSITIVE_INFINITY;

      const decisionReadiness = getAIMDecisionReadiness({
        confidenceScore: avgConfidence,
        freshnessAgeHours,
        hasActionSignals: (recommendationsCount || 0) > 0 || alertSummary.active > 0,
        liveSignalCount,
      });

      const evidenceContract = buildAIMEvidenceContract({
        latestAt: latestMetricData?.timestamp ?? null,
        sourceLabel: liveSignalCount >= 4 ? 'Source-backed' : liveSignalCount >= 2 ? 'Derived' : 'Heuristic',
        decisionReadiness,
        evidenceSignals: liveSignalCount,
        totalSignals: 5,
        confidenceScore: Math.round(avgConfidence),
        summary:
          'Evidence for AIM comes from connected sources, fresh metrics, live recommendations, predictive alerts, and tracked execution state.',
        missingEvidence:
          liveSignalCount >= 4
            ? ['Outcome verification from completed work would strengthen future recommendations.']
            : ['More fresh metric history', 'Sustained recommendation pressure', 'Closed-loop execution outcomes'],
        assumptions: ['Confidence combines recommendation quality, forecast accuracy, and live-signal coverage.'],
      });

      const intelligenceHealth = buildAIMIntelligenceHealth({
        latestMetricTimestamp: latestMetricData?.timestamp ?? null,
        recommendations: (recommendationsData as any[]) || [],
        alerts: (alertsData as any[]) || [],
        actionItems: (actionItemsData as any[]) || [],
      });

      setStats(prev => ({
        ...prev,
        dataSourcesCount: platformDataSourceCount,
        lastRefreshTime: latestSignalTimestamp
          ? new Date(latestSignalTimestamp)
          : null,
        recommendationsCount: recommendationsCount || 0,
        actionCenterCount: trackedWorkSummary.total,
        predictiveAlertsCount: alertSummary.active,
        predictiveAlertsNewCount: alertSummary.new,
        aiConfidence: evidenceContract.confidenceScore || Math.round(avgConfidence),
        evidenceCoverage: evidenceContract.evidenceCoverage ?? evidenceCoverage,
        evidenceSignals: evidenceContract.evidenceSignals ?? liveSignalCount,
        decisionReadiness: evidenceContract.decisionReadiness,
        predictedImpact: Math.round(totalPredictedImpact),
        alertLeadTime: Math.round(avgLeadTime),
        intelligenceHealth,
        loading: false,
        error: null,
      }));
    } catch (error) {
      console.error('Error fetching AIM stats:', error);
      setStats(prev => ({
        ...prev,
        loading: false,
        error: 'Failed to load AIM statistics',
      }));
    }
  }, []);

  useEffect(() => {
    const orgId = organization?.id;
    if (!orgId) {
      setStats(prev => ({ ...prev, loading: false }));
      return;
    }

    fetchAIMStats(orgId);

    // ── Real-time subscriptions ──────────────────────────────────────────────

    // Alerts channel
    const alertsChannel = supabase
      .channel('aim-alerts-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alerts', filter: `organization_id=eq.${orgId}` },
        () => {
          fetchAIMStats(orgId);
          triggerPulse('alertsPulse');
        }
      )
      .subscribe();

    // Recommendations channel
    const recsChannel = supabase
      .channel('aim-recommendations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recommendations' },
        () => {
          fetchAIMStats(orgId);
          triggerPulse('recommendationsPulse');
        }
      )
      .subscribe();

    // Action items channel
    const actionChannel = supabase
      .channel('aim-action-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'action_items', filter: `organization_id=eq.${orgId}` },
        () => {
          fetchAIMStats(orgId);
          triggerPulse('actionPulse');
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dmaic_projects', filter: `organization_id=eq.${orgId}` },
        () => {
          fetchAIMStats(orgId);
          triggerPulse('actionPulse');
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kaizen_items', filter: `organization_id=eq.${orgId}` },
        () => {
          fetchAIMStats(orgId);
          triggerPulse('actionPulse');
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(alertsChannel);
      supabase.removeChannel(recsChannel);
      supabase.removeChannel(actionChannel);
    };
  }, [organization?.id, fetchAIMStats, triggerPulse]);

  useEffect(() => {
    const orgId = organization?.id;
    if (!orgId) return;

    const refreshOracleSignals = () => {
      fetchAIMStats(orgId);
    };

    window.addEventListener('focus', refreshOracleSignals);
    window.addEventListener('storage', refreshOracleSignals);

    return () => {
      window.removeEventListener('focus', refreshOracleSignals);
      window.removeEventListener('storage', refreshOracleSignals);
    };
  }, [organization?.id, fetchAIMStats]);

  return stats;
};
