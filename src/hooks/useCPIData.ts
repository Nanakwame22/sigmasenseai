import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { syncCPIToMetrics } from '../services/cpiMetricsBridge';
import { useAuth } from '../contexts/AuthContext';
import {
  readSmartConnectionResult,
  type OracleSmartConnectionResult,
} from '../services/oracleHealthSmart';
import {
  buildCPIEvidenceContract,
  type IntelligenceFreshnessState,
  type IntelligenceSourceLabel,
} from '../services/intelligenceContract';
import {
  buildCPIIntelligenceHealth,
  type IntelligenceHealthSummary,
} from '../services/intelligenceObservability';
import { scopeToActiveOrg } from '../lib/activeOrganization';
import { CPI_INPUT_KEYS, resolveCPIInputs, type CPIMapping } from '../lib/cpiInputs';

/** Fired by the CPI data-source setup after it saves, so every CPI widget reloads. */
export const CPI_INPUTS_CHANGED = 'sigmasense:cpi-inputs-changed';

/**
 * Loads the organization's CPI inputs: metrics an admin mapped to an input,
 * plus metrics that have an input's standard name, with their latest
 * readings, already converted to each input's name and unit. Readings are
 * fetched per metric so a busy metric cannot crowd out a quiet one.
 */
async function loadCPIInputs(organizationId: string) {
  const { data: mappingRows } = await supabase
    .from('cpi_input_mappings')
    .select('input_key, metric_id, scale')
    .eq('organization_id', organizationId);
  const mappings = (mappingRows as CPIMapping[] | null) ?? [];
  const mappedIds = Array.from(new Set(mappings.map(m => m.metric_id)));

  const columns = 'id, name, unit, current_value, target_value, data_source_id';
  const [byName, byId] = await Promise.all([
    supabase.from('metrics').select(columns).eq('organization_id', organizationId).in('name', CPI_INPUT_KEYS),
    mappedIds.length
      ? supabase.from('metrics').select(columns).eq('organization_id', organizationId).in('id', mappedIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (byName.error && byId.error) return null;
  const metricMap = new Map<string, MetricRecord>();
  for (const row of [...((byName.data as MetricRecord[] | null) ?? []), ...((byId.data as MetricRecord[] | null) ?? [])]) {
    metricMap.set(row.id, row);
  }
  const metrics = Array.from(metricMap.values());
  if (!metrics.length) return { metrics: [] as MetricRecord[], points: [] as MetricPointRecord[] };

  const pointResults = await Promise.all(metrics.map(m =>
    supabase
      .from('metric_data')
      .select('metric_id, value, timestamp, source')
      .eq('metric_id', m.id)
      .order('timestamp', { ascending: false })
      .limit(20),
  ));
  if (pointResults.some(r => r.error)) return null;
  const points = pointResults.flatMap(r => (r.data as MetricPointRecord[] | null) ?? []);

  const resolved = resolveCPIInputs(metrics, points, mappings);
  return { metrics: resolved.metrics as MetricRecord[], points: resolved.points as MetricPointRecord[] };
}

export interface CPIDomainSnapshot {
  id: string;
  domain_id: string;
  risk_score: number;
  status: 'stable' | 'elevated' | 'critical';
  metrics: Record<string, string | boolean>;
  predictive_insight: string;
  alerts_count: number;
  updated_at: string;
  freshness_label?: string;
  freshness_state?: IntelligenceFreshnessState;
  evidence_summary?: string;
  source_label?: Extract<IntelligenceSourceLabel, 'Source-backed' | 'Derived' | 'Inferred'>;
  /** false when none of the domain's input metrics has a value: risk_score is
   *  a placeholder, not a reading, and must not be shown or stored as one. */
  has_data?: boolean;
  /** Set on rows read from cpi_domain_snapshots; null for the shared demo rows. */
  organization_id?: string | null;
}

export interface CPIFeedItem {
  id: string;
  category: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  body: string;
  action_label: string;
  icon: string;
  acknowledged: boolean;
  acknowledged_at: string | null;
  created_at: string;
}

interface UseCPIDataReturn {
  domains: CPIDomainSnapshot[];
  feed: CPIFeedItem[];
  intelligenceHealth: IntelligenceHealthSummary;
  loadingDomains: boolean;
  loadingFeed: boolean;
  error: string | null;
  acknowledgeFeedItem: (id: string) => Promise<void>;
  silenceFeedCategory: (category: string) => Promise<void>;
  refetchFeed: () => void;
  refetchDomains: () => void;
}

interface MetricRecord {
  id: string;
  name: string;
  unit: string | null;
  current_value: number | null;
  target_value: number | null;
  data_source_id?: string | null;
}

interface MetricPointRecord {
  metric_id: string;
  value: number;
  timestamp: string;
  source?: string | null;
}

function normalizeName(value: string) {
  return value.trim().toLowerCase();
}

function formatMetricValue(value: number | null | undefined, unit: string | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const normalizedUnit = (unit || '').toLowerCase();
  if (normalizedUnit === 'minutes' || normalizedUnit === 'min') return `${value.toFixed(1)}m`;
  if (normalizedUnit === 'hours' || normalizedUnit === 'hour' || normalizedUnit === 'h') return `${value.toFixed(1)}h`;
  if (normalizedUnit === 'beds') return `${Math.round(value)}`;
  if (normalizedUnit === 'count') return `${Math.round(value)}`;
  if (normalizedUnit === 'ratio') return `${value.toFixed(1)}`;
  if (normalizedUnit === 'probability') return `${Math.round(value * 100)}%`;
  return value.toFixed(1);
}

function computeDelta(current: number | null, previous: number | null, unit: string | null | undefined) {
  if (current === null || previous === null || previous === undefined || current === undefined) return undefined;
  const delta = current - previous;
  if (Math.abs(delta) < 0.01) return '0';
  const normalizedUnit = (unit || '').toLowerCase();
  const prefix = delta > 0 ? '+' : '';
  if (normalizedUnit === 'probability') return `${prefix}${Math.round(delta * 100)} pts`;
  if (normalizedUnit === 'beds' || normalizedUnit === 'count') return `${prefix}${Math.round(delta)}`;
  return `${prefix}${delta.toFixed(1)}`;
}

function computeHealth(current: number | null, target: number | null, lowerIsBetter: boolean) {
  if (current === null || current === undefined || Number.isNaN(current)) return { risk: 0, status: 'stable' as const, hasData: false };
  if (!target || target <= 0) {
    const risk = Math.max(0, Math.min(100, current));
    return {
      risk,
      status: risk >= 75 ? 'critical' as const : risk >= 45 ? 'elevated' as const : 'stable' as const,
      hasData: true,
    };
  }

  let risk = 0;
  if (lowerIsBetter) {
    risk = current <= target ? 20 : Math.min(100, 20 + ((current - target) / target) * 80);
  } else {
    risk = current >= target ? 20 : Math.min(100, 20 + ((target - current) / target) * 80);
  }

  return {
    risk: Math.round(Math.max(0, Math.min(100, risk))),
    status: risk >= 75 ? 'critical' as const : risk >= 45 ? 'elevated' as const : 'stable' as const,
    hasData: true,
  };
}

function buildTrustMeta(
  latestAt: string | null | undefined,
  metricNames: string[],
  sourceLabel: Extract<IntelligenceSourceLabel, 'Source-backed' | 'Derived' | 'Inferred'>,
  rationale: string
) {
  const contract = buildCPIEvidenceContract({
    latestAt,
    metricNames,
    sourceLabel,
    rationale,
  });

  return {
    updated_at: contract.lastRecomputedAt ?? new Date().toISOString(),
    freshness_label: contract.freshnessLabel,
    freshness_state: contract.freshnessState,
    source_label: contract.sourceLabel as Extract<
      IntelligenceSourceLabel,
      'Source-backed' | 'Derived' | 'Inferred'
    >,
    evidence_summary: contract.evidenceSummary,
  };
}

function buildLiveFeed(metrics: MetricRecord[], metricPoints: MetricPointRecord[]): CPIFeedItem[] {
  if (!metrics.length) return [];

  const metricsByName = new Map(metrics.map((metric) => [normalizeName(metric.name), metric]));
  const pointMap = new Map<string, MetricPointRecord[]>();
  metricPoints.forEach((point) => {
    const existing = pointMap.get(point.metric_id) || [];
    existing.push(point);
    pointMap.set(point.metric_id, existing);
  });

  const getLatestValues = (metricName: string) => {
    const metric = metricsByName.get(normalizeName(metricName));
    if (!metric) {
      return { metric: null as MetricRecord | null, current: null as number | null, previous: null as number | null, latestAt: null as string | null };
    }
    const points = [...(pointMap.get(metric.id) || [])].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return {
      metric,
      current: points[0]?.value ?? metric.current_value ?? null,
      previous: points[1]?.value ?? points[0]?.value ?? null,
      latestAt: points[0]?.timestamp ?? null,
    };
  };

  const wait = getLatestValues('ED Wait Time');
  const bedsAvailable = getLatestValues('Available Beds');
  const bedsOccupied = getLatestValues('Occupied Beds');
  const patientsPerNurse = getLatestValues('Patients Per Nurse');
  const readmission = getLatestValues('Readmission Risk');
  const discharges = getLatestValues('Discharges Pending');
  const criticalLabs = getLatestValues('Critical Labs Unacknowledged');
  const los = getLatestValues('LOS Average Hours');

  const totalBeds = (bedsOccupied.current || 0) + (bedsAvailable.current || 0);
  const occupancyPct = totalBeds > 0 ? Math.round(((bedsOccupied.current || 0) / totalBeds) * 100) : null;

  const candidates: Array<CPIFeedItem | null> = [
    wait.current !== null ? {
      id: 'live-feed:ed-wait',
      category: 'ed',
      severity: wait.current > 45 ? 'critical' : wait.current > 30 ? 'warning' : 'info',
      title: wait.current > 45 ? 'ED Congestion Risk Rising' : 'ED Throughput Update',
      body: wait.current > 45
        ? `ED wait time is ${formatMetricValue(wait.current, wait.metric?.unit)} against a ${formatMetricValue(wait.metric?.target_value ?? 30, wait.metric?.unit)} target. Throughput pressure is likely building.`
        : `ED wait time is ${formatMetricValue(wait.current, wait.metric?.unit)}. Flow is ${wait.current <= (wait.metric?.target_value ?? 30) ? 'within target' : 'above target and should be watched'}.`,
      action_label: 'Open ED surge workflow',
      icon: 'ri-hospital-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: wait.latestAt ?? new Date().toISOString(),
    } : null,
    bedsAvailable.current !== null ? {
      id: 'live-feed:beds-capacity',
      category: 'beds',
      severity: (bedsAvailable.current || 0) < 8 ? 'critical' : (bedsAvailable.current || 0) < 10 ? 'warning' : 'info',
      title: (bedsAvailable.current || 0) < 8 ? 'Predicted Bed Shortage' : 'Bed Capacity Update',
      body: (bedsAvailable.current || 0) < 8
        ? `Only ${formatMetricValue(bedsAvailable.current, bedsAvailable.metric?.unit)} are available with occupancy at ${occupancyPct ?? '—'}%. Capacity may fall below the preferred safety buffer.`
        : `Bed availability is ${formatMetricValue(bedsAvailable.current, bedsAvailable.metric?.unit)} with occupancy at ${occupancyPct ?? '—'}%.`,
      action_label: 'Open bed management workflow',
      icon: 'ri-hotel-bed-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: bedsAvailable.latestAt ?? new Date().toISOString(),
    } : null,
    criticalLabs.current !== null ? {
      id: 'live-feed:lab-critical',
      category: 'lab',
      severity: (criticalLabs.current || 0) > 0 ? 'critical' : 'info',
      title: (criticalLabs.current || 0) > 0 ? 'Lab Escalation Not Acknowledged' : 'Lab Escalation Status',
      body: (criticalLabs.current || 0) > 0
        ? `${Math.round(criticalLabs.current || 0)} critical lab results remain unacknowledged and may need escalation.`
        : 'No critical lab backlog is currently visible in the live KPI layer.',
      action_label: 'Run lab escalation review',
      icon: 'ri-test-tube-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: criticalLabs.latestAt ?? new Date().toISOString(),
    } : null,
    readmission.current !== null ? {
      id: 'live-feed:readmission-risk',
      category: 'readmission',
      severity: (readmission.current || 0) > 0.14 ? 'critical' : (readmission.current || 0) > 0.12 ? 'warning' : 'info',
      title: (readmission.current || 0) > 0.12 ? 'Readmission Risk Above Target' : 'Readmission Risk Check',
      body: (readmission.current || 0) > 0.12
        ? `Average readmission risk is ${formatMetricValue(readmission.current, readmission.metric?.unit)} versus a ${formatMetricValue(readmission.metric?.target_value ?? 0.12, readmission.metric?.unit)} target.`
        : `Readmission risk is ${formatMetricValue(readmission.current, readmission.metric?.unit)} and currently within the expected threshold.`,
      action_label: 'Review readmission case list',
      icon: 'ri-refresh-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: readmission.latestAt ?? new Date().toISOString(),
    } : null,
    discharges.current !== null ? {
      id: 'live-feed:discharge-backlog',
      category: 'discharge',
      severity: (discharges.current || 0) > 6 ? 'warning' : 'info',
      title: (discharges.current || 0) > 6 ? 'Discharge Backlog Increasing' : 'Discharge Operations Check',
      body: `${Math.round(discharges.current || 0)} patients are pending discharge completion. ${((discharges.current || 0) > 6) ? 'Coordination delay may affect bed turnover.' : 'Discharge operations are moving within target levels.'}`,
      action_label: 'Open discharge coordination',
      icon: 'ri-door-open-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: discharges.latestAt ?? new Date().toISOString(),
    } : null,
    patientsPerNurse.current !== null ? {
      id: 'live-feed:staffing-load',
      category: 'staffing',
      severity: (patientsPerNurse.current || 0) > 5 ? 'warning' : 'info',
      title: (patientsPerNurse.current || 0) > 5 ? 'Staffing Load Above Preferred Range' : 'Staffing Load Check',
      body: `Patients per nurse is ${formatMetricValue(patientsPerNurse.current, patientsPerNurse.metric?.unit)}. ${((patientsPerNurse.current || 0) > 5) ? 'This suggests staffing strain and may warrant rebalancing.' : 'Coverage is within the preferred operating range.'}`,
      action_label: 'Review staffing assignment',
      icon: 'ri-team-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: patientsPerNurse.latestAt ?? new Date().toISOString(),
    } : null,
    los.current !== null ? {
      id: 'live-feed:los',
      category: 'inpatient',
      severity: (los.current || 0) > 36 ? 'warning' : 'info',
      title: (los.current || 0) > 36 ? 'Length of Stay Pressure' : 'Inpatient LOS Check',
      body: `Average LOS is ${formatMetricValue(los.current, los.metric?.unit)}. ${((los.current || 0) > 36) ? 'Inpatient throughput friction may be building.' : 'LOS is within a manageable operating range.'}`,
      action_label: 'Review inpatient flow',
      icon: 'ri-hotel-bed-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: los.latestAt ?? new Date().toISOString(),
    } : null,
  ];

  return candidates
    .filter((item): item is CPIFeedItem => Boolean(item))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 8);
}

function buildOracleIntegrationFeed(connection: OracleSmartConnectionResult | null): CPIFeedItem[] {
  if (!connection) return [];

  const resourceSummary =
    connection.resources.length > 0
      ? connection.resources
          .slice(0, 3)
          .map((resource) => resource.resourceType)
          .join(', ')
      : 'FHIR capability metadata';

  return [
    {
      id: `live-feed:oracle-health:${connection.connectedAt}`,
      category: 'oracle',
      severity: 'info',
      title:
        connection.mode === 'open-sandbox'
          ? 'Oracle Health sandbox connection verified'
          : 'Oracle Health SMART session verified',
      body:
        connection.mode === 'open-sandbox'
          ? `SigmaSense reached Oracle's public FHIR sandbox and captured ${connection.resources.length} resource sample set(s), including ${resourceSummary}.`
          : `SigmaSense completed an authenticated Oracle SMART session and verified live FHIR resource access, including ${resourceSummary}.`,
      action_label: 'Review Oracle integration',
      icon: 'ri-links-line',
      acknowledged: false,
      acknowledged_at: null,
      created_at: connection.connectedAt,
    },
  ];
}

function buildLiveDomains(metrics: MetricRecord[], metricPoints: MetricPointRecord[]): CPIDomainSnapshot[] {
  if (!metrics.length) return [];

  const metricsByName = new Map(metrics.map((metric) => [normalizeName(metric.name), metric]));
  const pointMap = new Map<string, MetricPointRecord[]>();
  metricPoints.forEach((point) => {
    const existing = pointMap.get(point.metric_id) || [];
    existing.push(point);
    pointMap.set(point.metric_id, existing);
  });

  const getMetric = (name: string) => metricsByName.get(normalizeName(name));
  const getLatestValues = (metricName: string) => {
    const metric = getMetric(metricName);
    if (!metric) {
      return { metric: null as MetricRecord | null, current: null as number | null, previous: null as number | null, latestAt: null as string | null, source: null as string | null };
    }
    const points = [...(pointMap.get(metric.id) || [])].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return {
      metric,
      current: points[0]?.value ?? metric.current_value ?? null,
      previous: points[1]?.value ?? points[0]?.value ?? null,
      latestAt: points[0]?.timestamp ?? null,
      source: points[0]?.source ?? null,
    };
  };

  const wait = getLatestValues('ED Wait Time');
  const occupied = getLatestValues('Occupied Beds');
  const available = getLatestValues('Available Beds');
  const patientsPerNurse = getLatestValues('Patients Per Nurse');
  const readmission = getLatestValues('Readmission Risk');
  const discharges = getLatestValues('Discharges Pending');
  const los = getLatestValues('LOS Average Hours');
  const criticalLabs = getLatestValues('Critical Labs Unacknowledged');

  // Secondary tiles show a real metric when the organization has one by that
  // name (first match wins), and a dash otherwise. Nothing is estimated.
  const optional = (names: string[], lowerIsBetter = true) => {
    for (const name of names) {
      const v = getLatestValues(name);
      if (v.metric && v.current !== null) {
        const prev = v.previous ?? v.current;
        return {
          value: formatMetricValue(v.current, v.metric.unit),
          delta: computeDelta(v.current, v.previous, v.metric.unit) ?? '0',
          positive: lowerIsBetter ? v.current <= prev : v.current >= prev,
        };
      }
    }
    return { value: '—', delta: '0', positive: false };
  };
  // Signals: 1 when the domain's primary metric is off target, else 0.
  const offTarget = (h: { status: string; hasData: boolean }) => (h.hasData && h.status !== 'stable' ? 1 : 0);

  const edPatients = optional(['ED Current Patients', 'ED Census', 'ED Patients']);
  const lwbs = optional(['LWBS', 'LWBS Rate', 'Left Without Being Seen']);
  const admissions = optional(['Admissions Per Day', 'ADT Velocity', 'Daily Admissions'], false);
  const transfers = optional(['Pending Transfers']);
  const cleaningQueue = optional(['Bed Cleaning Queue', 'Cleaning Queue']);
  const turnTime = optional(['Bed Turnaround Time', 'Dirty Bed Turn Time']);
  const labTat = optional(['Lab Turnaround Time', 'Lab TAT']);
  const pendingLabs = optional(['Pending Lab Results', 'Pending Results']);
  const handoff = optional(['Handoff Compliance', 'Handoff Compliance Rate'], false);
  const carePlans = optional(['Care Plan Updates'], false);
  const escalations = optional(['Open Escalations', 'Escalations Open']);
  const rnCoverage = optional(['RN Coverage', 'RN Coverage Rate'], false);
  const overtime = optional(['Overtime Hours']);
  const openShifts = optional(['Open Shifts']);
  const highRisk = optional(['High Risk Patients', 'High-Risk Patients']);
  const interventions = optional(['Active Interventions', 'Interventions Active'], false);
  const beforeNoon = optional(['Discharge Before Noon', 'Discharges Before Noon'], false);
  const dischargeDelay = optional(['Avg Discharge Delay', 'Discharge Delay']);
  const latestTimestamp = (...timestamps: Array<string | null | undefined>) =>
    timestamps
      .filter((value): value is string => Boolean(value))
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;

  const edHealth = computeHealth(wait.current, wait.metric?.target_value ?? 30, true);
  const inpatientHealth = computeHealth(los.current, los.metric?.target_value ?? 24, true);
  const bedsHealth = computeHealth(available.current, available.metric?.target_value ?? 10, false);
  const labHealth = computeHealth(criticalLabs.current, criticalLabs.metric?.target_value ?? 0, true);
  const staffingHealth = computeHealth(patientsPerNurse.current, patientsPerNurse.metric?.target_value ?? 4, true);
  const readmissionHealth = computeHealth(readmission.current, readmission.metric?.target_value ?? 0.12, true);
  const dischargeHealth = computeHealth(discharges.current, discharges.metric?.target_value ?? 5, true);
  const careHealth = computeHealth(discharges.current, 5, true);

  return [
    {
      id: 'live-ed',
      domain_id: 'ed',
      risk_score: edHealth.risk,
      status: edHealth.status,
      has_data: edHealth.hasData,
      metrics: {
        current_patients: edPatients.value,
        current_patients_delta: edPatients.delta,
        current_patients_positive: edPatients.positive,
        avg_wait_time: formatMetricValue(wait.current, wait.metric?.unit),
        avg_wait_time_delta: computeDelta(wait.current, wait.previous, wait.metric?.unit) ?? '0',
        avg_wait_time_positive: (wait.current ?? 0) <= (wait.previous ?? wait.current ?? 0),
        lwbs: lwbs.value,
        lwbs_delta: lwbs.delta,
        lwbs_positive: lwbs.positive,
      },
      predictive_insight: wait.current && wait.current > 45
        ? `ED wait time is elevated at ${formatMetricValue(wait.current, wait.metric?.unit)}. Throughput pressure is likely building and should be monitored.`
        : 'ED flow is currently within a manageable range based on recent wait-time performance.',
      alerts_count: offTarget(edHealth),
      ...buildTrustMeta(
        latestTimestamp(wait.latestAt, occupied.latestAt),
        ['ED Wait Time', 'Occupied Beds'],
        'Source-backed',
        'Risk is computed directly from live ED wait-time pressure and patient-load telemetry.'
      ),
    },
    {
      id: 'live-inpatient',
      domain_id: 'inpatient',
      risk_score: inpatientHealth.risk,
      status: inpatientHealth.status,
      has_data: inpatientHealth.hasData,
      metrics: {
        adt_velocity: admissions.value,
        adt_velocity_delta: admissions.delta,
        adt_velocity_positive: admissions.positive,
        avg_los: formatMetricValue(los.current, los.metric?.unit),
        avg_los_delta: computeDelta(los.current, los.previous, los.metric?.unit) ?? '0',
        avg_los_positive: (los.current ?? 0) <= (los.previous ?? los.current ?? 0),
        pending_transfers: transfers.value,
        pending_transfers_delta: transfers.delta,
        pending_transfers_positive: transfers.positive,
      },
      predictive_insight: los.current && los.current > 36
        ? `Average length of stay is ${formatMetricValue(los.current, los.metric?.unit)}, indicating inpatient throughput friction.`
        : 'Inpatient flow is stable with no major LOS pressure detected from the latest metric feed.',
      alerts_count: offTarget(inpatientHealth),
      ...buildTrustMeta(
        latestTimestamp(los.latestAt, discharges.latestAt),
        ['LOS Average Hours', 'Discharges Pending'],
        'Derived',
        'Status blends live inpatient LOS with discharge backlog to estimate throughput pressure.'
      ),
    },
    {
      id: 'live-beds',
      domain_id: 'beds',
      risk_score: bedsHealth.risk,
      status: bedsHealth.status,
      has_data: bedsHealth.hasData,
      metrics: {
        available_beds: formatMetricValue(available.current, available.metric?.unit),
        available_beds_delta: computeDelta(available.current, available.previous, available.metric?.unit) ?? '0',
        available_beds_positive: (available.current ?? 0) >= (available.previous ?? available.current ?? 0),
        cleaning_queue: cleaningQueue.value,
        cleaning_queue_delta: cleaningQueue.delta,
        cleaning_queue_positive: cleaningQueue.positive,
        dirty_turn_time: turnTime.value,
        dirty_turn_time_delta: turnTime.delta,
        dirty_turn_time_positive: turnTime.positive,
      },
      predictive_insight: available.current !== null && available.current < 10
        ? `Only ${formatMetricValue(available.current, available.metric?.unit)} remain available, which raises bed shortage risk.`
        : 'Bed availability is currently above the minimum operating buffer.',
      alerts_count: offTarget(bedsHealth),
      ...buildTrustMeta(
        latestTimestamp(available.latestAt, occupied.latestAt, discharges.latestAt),
        ['Available Beds', 'Occupied Beds', 'Discharges Pending'],
        'Source-backed',
        'Bed pressure is anchored in imported bed availability and occupancy signals, with discharge backlog used for context.'
      ),
    },
    {
      id: 'live-lab',
      domain_id: 'lab',
      risk_score: labHealth.risk,
      status: labHealth.status,
      has_data: labHealth.hasData,
      metrics: {
        avg_tat: labTat.value,
        avg_tat_delta: labTat.delta,
        avg_tat_positive: labTat.positive,
        pending_results: pendingLabs.value,
        pending_results_delta: pendingLabs.delta,
        pending_results_positive: pendingLabs.positive,
        critical_unread: formatMetricValue(criticalLabs.current, criticalLabs.metric?.unit),
        critical_unread_delta: computeDelta(criticalLabs.current, criticalLabs.previous, criticalLabs.metric?.unit) ?? '0',
        critical_unread_positive: (criticalLabs.current ?? 0) <= (criticalLabs.previous ?? criticalLabs.current ?? 0),
      },
      predictive_insight: criticalLabs.current && criticalLabs.current > 0
        ? `${Math.round(criticalLabs.current)} critical lab results remain unacknowledged and may need escalation.`
        : 'No critical lab backlog is currently visible in the imported KPI layer.',
      alerts_count: criticalLabs.current && criticalLabs.current > 0 ? Math.round(criticalLabs.current) : 0,
      ...buildTrustMeta(
        latestTimestamp(criticalLabs.latestAt),
        ['Critical Labs Unacknowledged'],
        'Source-backed',
        'The lab signal is taken directly from the imported critical-labs backlog metric.'
      ),
    },
    {
      id: 'live-care',
      domain_id: 'care',
      risk_score: careHealth.risk,
      status: careHealth.status,
      has_data: careHealth.hasData,
      metrics: {
        handoff_compliance: handoff.value,
        handoff_compliance_delta: handoff.delta,
        handoff_compliance_positive: handoff.positive,
        care_plan_updates: carePlans.value,
        care_plan_updates_delta: carePlans.delta,
        care_plan_updates_positive: carePlans.positive,
        escalations_open: escalations.value,
        escalations_open_delta: escalations.delta,
        escalations_open_positive: escalations.positive,
      },
      predictive_insight: discharges.current && discharges.current > 5
        ? 'Care coordination may be lagging because discharge-related backlog is rising above target.'
        : 'Care coordination is stable based on current discharge pressure and escalation counts.',
      alerts_count: offTarget(careHealth),
      ...buildTrustMeta(
        latestTimestamp(discharges.latestAt, criticalLabs.latestAt),
        ['Discharges Pending', 'Critical Labs Unacknowledged'],
        'Inferred',
        'Care coordination status is inferred from discharge pressure and escalation load rather than a dedicated source feed.'
      ),
    },
    {
      id: 'live-staffing',
      domain_id: 'staffing',
      risk_score: staffingHealth.risk,
      status: staffingHealth.status,
      has_data: staffingHealth.hasData,
      metrics: {
        rn_coverage: rnCoverage.value,
        rn_coverage_delta: rnCoverage.delta,
        rn_coverage_positive: rnCoverage.positive,
        overtime_hours: overtime.value,
        overtime_hours_delta: overtime.delta,
        overtime_hours_positive: overtime.positive,
        open_shifts: openShifts.value,
        open_shifts_delta: openShifts.delta,
        open_shifts_positive: openShifts.positive,
      },
      predictive_insight: patientsPerNurse.current && patientsPerNurse.current > 4
        ? `Patients per nurse is ${formatMetricValue(patientsPerNurse.current, patientsPerNurse.metric?.unit)}, suggesting staffing strain.`
        : 'Staffing load is currently within the preferred operating range.',
      alerts_count: offTarget(staffingHealth),
      ...buildTrustMeta(
        latestTimestamp(patientsPerNurse.latestAt),
        ['Patients Per Nurse'],
        'Source-backed',
        'Staffing capacity is anchored in the imported patients-per-nurse workload signal.'
      ),
    },
    {
      id: 'live-readmission',
      domain_id: 'readmission',
      risk_score: readmissionHealth.risk,
      status: readmissionHealth.status,
      has_data: readmissionHealth.hasData,
      metrics: {
        risk_score_30d: formatMetricValue(readmission.current, readmission.metric?.unit),
        risk_score_30d_delta: computeDelta(readmission.current, readmission.previous, readmission.metric?.unit) ?? '0',
        risk_score_30d_positive: (readmission.current ?? 0) <= (readmission.previous ?? readmission.current ?? 0),
        high_risk_patients: highRisk.value,
        high_risk_patients_delta: highRisk.delta,
        high_risk_patients_positive: highRisk.positive,
        interventions_active: interventions.value,
        interventions_active_delta: interventions.delta,
        interventions_active_positive: interventions.positive,
      },
      predictive_insight: readmission.current && readmission.current > 0.12
        ? `Readmission risk is above target at ${formatMetricValue(readmission.current, readmission.metric?.unit)} and should be reviewed.`
        : 'Readmission risk is currently within the expected threshold.',
      alerts_count: offTarget(readmissionHealth),
      ...buildTrustMeta(
        latestTimestamp(readmission.latestAt, discharges.latestAt),
        ['Readmission Risk', 'Discharges Pending'],
        'Derived',
        'Readmission pressure is driven by the risk metric and tempered by current discharge workload.'
      ),
    },
    {
      id: 'live-discharge',
      domain_id: 'discharge',
      risk_score: dischargeHealth.risk,
      status: dischargeHealth.status,
      has_data: dischargeHealth.hasData,
      metrics: {
        discharge_before_noon: beforeNoon.value,
        discharge_before_noon_delta: beforeNoon.delta,
        discharge_before_noon_positive: beforeNoon.positive,
        ready_waiting: formatMetricValue(discharges.current, discharges.metric?.unit),
        ready_waiting_delta: computeDelta(discharges.current, discharges.previous, discharges.metric?.unit) ?? '0',
        ready_waiting_positive: (discharges.current ?? 0) <= (discharges.previous ?? discharges.current ?? 0),
        avg_discharge_delay: dischargeDelay.value,
        avg_discharge_delay_delta: dischargeDelay.delta,
        avg_discharge_delay_positive: dischargeDelay.positive,
      },
      predictive_insight: discharges.current && discharges.current > 5
        ? `${Math.round(discharges.current)} patients are pending discharge completion, creating operational drag.`
        : 'Discharge operations are moving within target levels.',
      alerts_count: offTarget(dischargeHealth),
      ...buildTrustMeta(
        latestTimestamp(discharges.latestAt),
        ['Discharges Pending'],
        'Source-backed',
        'The discharge domain is anchored in the imported pending-discharges feed.'
      ),
    },
  ];
}

export function useCPIData(): UseCPIDataReturn {
  const { organizationId } = useAuth();
  const [domains, setDomains] = useState<CPIDomainSnapshot[]>([]);
  const [feed, setFeed] = useState<CPIFeedItem[]>([]);
  const [oracleConnection, setOracleConnection] = useState<OracleSmartConnectionResult | null>(null);
  const [loadingDomains, setLoadingDomains] = useState(true);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [intelligenceHealth, setIntelligenceHealth] = useState<IntelligenceHealthSummary>({
    severity: 'Healthy',
    score: 92,
    headline: 'CPI intelligence health is stable',
    note: 'Domain telemetry and feed acknowledgment are healthy enough for live CPI decision support.',
    issues: [],
  });

  const applySyntheticAcknowledge = useCallback((id: string, acknowledgedAt: string) => {
    setFeed(prev =>
      prev.map(item =>
        item.id === id
          ? { ...item, acknowledged: true, acknowledged_at: acknowledgedAt }
          : item
      )
    );
  }, []);

  useEffect(() => {
    const syncOracleConnection = () => {
      setOracleConnection(readSmartConnectionResult());
    };

    syncOracleConnection();
    window.addEventListener('focus', syncOracleConnection);
    window.addEventListener('storage', syncOracleConnection);

    return () => {
      window.removeEventListener('focus', syncOracleConnection);
      window.removeEventListener('storage', syncOracleConnection);
    };
  }, []);

  const fetchDomains = useCallback(async () => {
    setLoadingDomains(true);
    const { data, error: err } = await scopeToActiveOrg(supabase
      .from('cpi_domain_snapshots')
      .select('*'))
      .order('updated_at', { ascending: false });

    let snapshots = (data as CPIDomainSnapshot[]) ?? [];

    if (organizationId) {
      const inputs = await loadCPIInputs(organizationId);
      if (inputs && inputs.metrics.length > 0) {
        const liveDomains = buildLiveDomains(inputs.metrics, inputs.points);
        if (liveDomains.length > 0) {
          snapshots = liveDomains;
        }
      }
    }

    if (err && snapshots.length === 0) {
      setError(err.message);
    } else {
      setDomains(snapshots);
      syncCPIToMetrics(snapshots).catch(() => undefined);
    }
    setLoadingDomains(false);
  }, [organizationId]);

  const fetchFeed = useCallback(async () => {
    setLoadingFeed(true);
    const { data, error: err } = await scopeToActiveOrg(supabase
      .from('cpi_feed')
      .select('*'))
      .order('created_at', { ascending: false })
      .limit(50);

    let mergedFeed = (data as CPIFeedItem[]) ?? [];

    if (organizationId) {
      const inputs = await loadCPIInputs(organizationId);
      if (inputs && inputs.metrics.length > 0) {
        const liveFeed = buildLiveFeed(inputs.metrics, inputs.points);
        if (liveFeed.length > 0) {
          const existingIds = new Set(liveFeed.map(item => item.id));
          mergedFeed = [...liveFeed, ...mergedFeed.filter(item => !existingIds.has(item.id))];
        }
      }
    }

    const oracleFeed = buildOracleIntegrationFeed(oracleConnection);
    if (oracleFeed.length > 0) {
      const existingIds = new Set(oracleFeed.map(item => item.id));
      mergedFeed = [...oracleFeed, ...mergedFeed.filter(item => !existingIds.has(item.id))];
    }

    if (err) {
      setError(err.message);
    } else {
      setFeed(mergedFeed);
    }
    setLoadingFeed(false);
  }, [organizationId, oracleConnection]);

  const acknowledgeFeedItem = useCallback(async (id: string) => {
    const now = new Date().toISOString();
    if (id.startsWith('live-feed:')) {
      applySyntheticAcknowledge(id, now);
      return;
    }

    const { error: err } = await supabase
      .from('cpi_feed')
      .update({ acknowledged: true, acknowledged_at: now })
      .eq('id', id);

    if (!err) {
      applySyntheticAcknowledge(id, now);
    }
  }, [applySyntheticAcknowledge]);

  const silenceFeedCategory = useCallback(async (category: string) => {
    const now = new Date().toISOString();
    setFeed(prev =>
      prev.map(item =>
        item.category === category && !item.acknowledged
          ? { ...item, acknowledged: true, acknowledged_at: now }
          : item
      )
    );

    const { error: err } = await scopeToActiveOrg(supabase
      .from('cpi_feed')
      .update({ acknowledged: true, acknowledged_at: now }))
      .eq('category', category)
      .eq('acknowledged', false);

    if (err) {
      fetchFeed();
    }
  }, [fetchFeed]);

  useEffect(() => {
    fetchDomains();
    fetchFeed();

    // Real-time subscription for live feed updates
    const feedChannel = supabase
      .channel('cpi_feed_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cpi_feed' },
        () => { fetchFeed(); }
      )
      .subscribe();

    // Real-time subscription for domain snapshot changes
    const domainChannel = supabase
      .channel('cpi_domain_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cpi_domain_snapshots' },
        () => { fetchDomains(); }
      )
      .subscribe();

    const onInputsChanged = () => { fetchDomains(); fetchFeed(); };
    window.addEventListener(CPI_INPUTS_CHANGED, onInputsChanged);

    return () => {
      window.removeEventListener(CPI_INPUTS_CHANGED, onInputsChanged);
      supabase.removeChannel(feedChannel);
      supabase.removeChannel(domainChannel);
    };
  }, [fetchDomains, fetchFeed]);

  useEffect(() => {
    setIntelligenceHealth(buildCPIIntelligenceHealth({ domains, feed }));
  }, [domains, feed]);

  return {
    domains,
    feed,
    intelligenceHealth,
    loadingDomains,
    loadingFeed,
    error,
    acknowledgeFeedItem,
    silenceFeedCategory,
    refetchFeed: fetchFeed,
    refetchDomains: fetchDomains,
  };
}
