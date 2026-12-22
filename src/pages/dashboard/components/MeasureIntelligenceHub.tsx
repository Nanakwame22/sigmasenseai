import React, { useState, useEffect } from 'react';
import GageRRStudy from '../../../components/feature/GageRRStudy';
import { imrLimits, processCapability, type GageRRResult } from '../../../services/sixSigma';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar, ScatterChart, Scatter, Cell } from 'recharts';
import ResponsiveContainer from '../../../components/common/ChartContainer';
import KPISelector from './KPISelector';

interface MeasureIntelligenceHubProps {
  projectId?: string;
  onSave?: () => void;
}

interface MSAResults {
  /** % study variation (AIAG): Gage R&R, repeatability, reproducibility, part-to-part. */
  gageRR: number;
  repeatability: number;
  reproducibility: number;
  partVariation: number;
  ndc: number;
  operators: Array<{
    name: string;
    bias: number;
    variance: number;
  }>;
  study?: GageRRResult;
}

interface CapabilityResults {
  cp: number;
  cpk: number;
  pp: number;
  ppk: number;
  /** Short-term sigma level (long-term Z + 1.5 shift). */
  sigmaLevel: number;
  /** Expected parts per million outside spec (overall/long-term distribution). */
  dpmo: number;
  observedPpm?: number;
  yield: number;
  n?: number;
  status: 'capable' | 'marginal' | 'incapable';
}

interface DataQualityMetrics {
  completeness: number;
  accuracy: number;
  consistency: number;
  timeliness: number;
  validity: number;
  overall: number;
}

interface MetricDataRow {
  value: number | string;
  timestamp: string;
}

interface DataSourceRow {
  id: string;
  name: string;
  type: string;
  file_data?: Record<string, unknown>[];
  created_at?: string;
  updated_at?: string;
}

interface BaselinePoint {
  day: string;
  value: number;
  ucl: number;
  lcl: number;
  mean: number;
}

interface VariabilityPoint {
  department: string;
  shift: string;
  avgWaitTime: number;
  variance: number;
}

const average = (values: number[]) => values.length > 0
  ? values.reduce((sum, value) => sum + value, 0) / values.length
  : 0;

const standardDeviation = (values: number[]) => {
  if (values.length <= 1) return 0;
  const mean = average(values);
  const variance = values.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / values.length;
  return Math.sqrt(variance);
};

const percentile = (values: number[], ratio: number) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(ratio * (sorted.length - 1))));
  return sorted[index];
};

const formatShiftBucket = (timestamp: string) => {
  const hour = new Date(timestamp).getHours();
  if (hour < 6) return 'Night';
  if (hour < 12) return 'Morning';
  if (hour < 18) return 'Afternoon';
  return 'Evening';
};

const normalCdf = (value: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(value));
  const d = 0.3989423 * Math.exp((-value * value) / 2);
  const probability = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return value > 0 ? 1 - probability : probability;
};

export const MeasureIntelligenceHub: React.FC<MeasureIntelligenceHubProps> = ({ projectId, onSave }) => {
  const { organization } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<'overview' | 'data-hub' | 'msa' | 'baseline' | 'capability' | 'variability'>('overview');
  
  // Selected KPI/Metric
  const [selectedKPI, setSelectedKPI] = useState<any>(null);
  const [showKPISelector, setShowKPISelector] = useState(false);
  
  // Measurement Intelligence Header Data
  const [headerMetrics, setHeaderMetrics] = useState<{
    primaryCTQ: string; baseline: number; current: number; target: number; gapPercent: number;
    dataQuality: number; measurementReliability: number | null; sigmaLevel: number | null;
  }>({
    primaryCTQ: 'No metric selected',
    baseline: 0,
    current: 0,
    target: 0,
    gapPercent: 0,
    dataQuality: 0,
    measurementReliability: null, // set from a Gage R&R study
    sigmaLevel: null, // set from a capability analysis
  });

  // Data Intelligence Hub
  const [dataSource, setDataSource] = useState({
    name: 'EHR System',
    type: 'SQL Database',
    records: 1250,
    columns: 15,
    lastSync: new Date().toISOString()
  });

  const [dataDiagnostics, setDataDiagnostics] = useState({
    missingValues: 3.2,
    duplicates: 0.8,
    outliers: 4.5,
    skewness: 0.23,
    timestampGaps: 2,
    variableTypes: { numeric: 8, categorical: 7 }
  });

  // MSA Results
  const [msaResults, setMSAResults] = useState<MSAResults | null>(null);
  const [runningMSA, setRunningMSA] = useState(false);

  // Baseline Performance
  const [baselineData, setBaselineData] = useState<BaselinePoint[]>([]);
  const [baselineStats, setBaselineStats] = useState({
    mean: 0,
    median: 0,
    stdDev: 0,
    variance: 0,
    q1: 0,
    q3: 0,
    controlLimits: { ucl: 0, lcl: 0 }
  });
  const [baselineValues, setBaselineValues] = useState<number[]>([]);

  // Capability Analysis
  const [capabilityResults, setCapabilityResults] = useState<CapabilityResults | null>(null);
  // Empty until the user enters them (pre-filled from the metric's thresholds when set).
  const [specLimits, setSpecLimits] = useState({ lsl: NaN, target: NaN, usl: NaN });

  // Data Quality
  const [dataQuality, setDataQuality] = useState<DataQualityMetrics>({
    completeness: 95,
    accuracy: 88,
    consistency: 92,
    timeliness: 85,
    validity: 90,
    overall: 90
  });

  // Variability Analysis
  const [variabilityData, setVariabilityData] = useState<VariabilityPoint[]>([]);
  const [segmentBy, setSegmentBy] = useState('department');

  // Toast notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' | 'info' } | null>(null);

  const addToast = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    loadMeasureData();
  }, [organization?.id, selectedKPI]);

  const loadMeasureData = async () => {
    if (!organization?.id) return;

    try {
      setLoading(true);
      await loadSourceDiagnostics();

      if (!selectedKPI) {
        const { data: metrics } = await supabase
          .from('metrics')
          .select('id, name, target_value, current_value, unit, lower_threshold, upper_threshold')
          .eq('organization_id', organization.id)
          .order('created_at', { ascending: false })
          .limit(25);

        if (metrics && metrics.length > 0) {
          // Start on the newest metric with enough readings for capability (10+).
          let pick = metrics[0];
          for (const m of metrics) {
            const { count } = await supabase
              .from('metric_data')
              .select('id', { count: 'exact', head: true })
              .eq('metric_id', m.id);
            if ((count ?? 0) >= 10) { pick = m; break; }
          }
          setSelectedKPI({
            ...pick,
            type: 'metric',
          });
          return;
        }
      }

      if (selectedKPI) {
        await loadBaselineFromKPI();
      } else {
        setBaselineData([]);
        setVariabilityData([]);
      }
    } catch (error) {
      console.error('Error loading Measure data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadSourceDiagnostics = async () => {
    if (!organization?.id) return;

    const { data: sources, error } = await supabase
      .from('data_sources')
      .select('id, name, type, file_data, created_at, updated_at')
      .eq('organization_id', organization.id)
      .limit(10);

    if (error || !sources || sources.length === 0) {
      return;
    }

    const latestSource = [...(sources as DataSourceRow[])].sort((a, b) =>
      new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()
    )[0];

    const sourceRows = Array.isArray(latestSource.file_data) ? latestSource.file_data : [];
    const columns = sourceRows.length > 0 ? Array.from(new Set(sourceRows.flatMap((row) => Object.keys(row)))) : [];
    const cellCount = Math.max(1, sourceRows.length * Math.max(1, columns.length));
    const missingCells = sourceRows.reduce((count, row) => (
      count + columns.filter((column) => {
        const value = row[column];
        return value === null || value === undefined || String(value).trim() === '';
      }).length
    ), 0);
    const duplicateRows = sourceRows.length - new Set(sourceRows.map((row) => JSON.stringify(row))).size;

    const numericColumns = columns.filter((column) =>
      sourceRows.some((row) => Number.isFinite(parseFloat(String(row[column] ?? ''))))
    );
    const primaryNumericValues = numericColumns.length > 0
      ? sourceRows
          .map((row) => parseFloat(String(row[numericColumns[0]] ?? '')))
          .filter((value) => Number.isFinite(value))
      : [];
    const numericMean = average(primaryNumericValues);
    const numericStdDev = standardDeviation(primaryNumericValues);
    const outlierCount = numericStdDev > 0
      ? primaryNumericValues.filter((value) => Math.abs((value - numericMean) / numericStdDev) > 3).length
      : 0;

    setDataSource({
      name: latestSource.name,
      type: latestSource.type,
      records: sourceRows.length,
      columns: columns.length,
      lastSync: latestSource.updated_at || latestSource.created_at || new Date().toISOString(),
    });

    const completeness = Math.max(0, Math.min(100, 100 - ((missingCells / cellCount) * 100)));
    const duplicatePercent = sourceRows.length > 0 ? (duplicateRows / sourceRows.length) * 100 : 0;
    const outlierPercent = primaryNumericValues.length > 0 ? (outlierCount / primaryNumericValues.length) * 100 : 0;
    const skewness = primaryNumericValues.length > 2 && numericStdDev > 0
      ? primaryNumericValues.reduce((sum, value) => sum + Math.pow((value - numericMean) / numericStdDev, 3), 0) / primaryNumericValues.length
      : 0;

    setDataDiagnostics({
      missingValues: parseFloat((100 - completeness).toFixed(1)),
      duplicates: parseFloat(duplicatePercent.toFixed(1)),
      outliers: parseFloat(outlierPercent.toFixed(1)),
      skewness: parseFloat(skewness.toFixed(2)),
      timestampGaps: columns.some((column) => column.toLowerCase().includes('time') || column.toLowerCase().includes('date')) ? 0 : 1,
      variableTypes: { numeric: numericColumns.length, categorical: Math.max(0, columns.length - numericColumns.length) }
    });

    const quality: DataQualityMetrics = {
      completeness: parseFloat(completeness.toFixed(0)),
      accuracy: parseFloat(Math.max(60, 100 - (outlierPercent * 1.6)).toFixed(0)),
      consistency: parseFloat(Math.max(50, 100 - (duplicatePercent * 4)).toFixed(0)),
      timeliness: latestSource.updated_at || latestSource.created_at
        ? parseFloat(Math.max(55, 100 - ((Date.now() - new Date(latestSource.updated_at || latestSource.created_at || Date.now()).getTime()) / 86400000) * 4).toFixed(0))
        : 80,
      validity: parseFloat(Math.max(60, 100 - ((100 - completeness) * 1.2)).toFixed(0)),
      overall: 0,
    };
    quality.overall = parseFloat(average([
      quality.completeness,
      quality.accuracy,
      quality.consistency,
      quality.timeliness,
      quality.validity,
    ]).toFixed(0));

    setDataQuality(quality);
  };

  const loadBaselineFromKPI = async () => {
    if (!selectedKPI) return;

    try {
      const { data, error } = await supabase
        .from('metric_data')
        .select('*')
        .eq('metric_id', selectedKPI.id)
        .order('timestamp', { ascending: false })
        .limit(100);

      if (error) throw error;

      if (data && data.length > 0) {
        const rows = (data as MetricDataRow[])
          .map((row) => ({
            value: parseFloat(String(row.value)),
            timestamp: row.timestamp,
          }))
          .filter((row) => Number.isFinite(row.value))
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        const values = rows.map((row) => row.value);
        const mean = average(values);
        const variance = values.length > 1 ? values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / (values.length - 1) : 0;
        const stdDev = Math.sqrt(variance);
        // Control limits from the average moving range (I-MR chart), not ±3 overall SD.
        const limits = values.length >= 2 ? imrLimits(values) : null;
        const ucl = limits ? limits.ucl : mean;
        const lcl = limits ? limits.lcl : mean;
        const median = percentile(values, 0.5);
        const q1 = percentile(values, 0.25);
        const q3 = percentile(values, 0.75);
        const latestValue = values[values.length - 1];
        const target = Number(selectedKPI.target_value) || 0;
        setBaselineValues(values);
        const num = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(v));
        setSpecLimits({
          lsl: num(selectedKPI.lower_threshold ?? selectedKPI.lower_spec_limit),
          target: num(selectedKPI.target_value),
          usl: num(selectedKPI.upper_threshold ?? selectedKPI.upper_spec_limit),
        });

        setBaselineStats({
          mean,
          median,
          stdDev,
          variance,
          q1,
          q3,
          controlLimits: { ucl, lcl }
        });

        setBaselineData(
          rows.slice(-30).map((row, index) => ({
            day: new Date(row.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' }) || String(index + 1),
            value: row.value,
            ucl,
            lcl,
            mean,
          }))
        );

        setHeaderMetrics(prev => ({
          ...prev,
          primaryCTQ: selectedKPI.name,
          baseline: parseFloat(mean.toFixed(1)),
          current: parseFloat(latestValue.toFixed(1)),
          target: parseFloat(target.toFixed(1)),
          gapPercent: parseFloat((target !== 0 ? ((latestValue - target) / target) * 100 : 0).toFixed(1)),
          dataQuality: dataQuality.overall,
        }));

        setVariabilityData(buildVariabilityData(rows));
        setCapabilityResults(null);
      }
    } catch (error) {
      console.error('Error loading baseline from KPI:', error);
    }
  };

  const buildVariabilityData = (rows: Array<{ value: number; timestamp: string }>): VariabilityPoint[] => {
    const groups = new Map<string, number[]>();
    rows.forEach((row) => {
      const date = new Date(row.timestamp);
      const day = date.toLocaleDateString([], { weekday: 'short' });
      const shift = formatShiftBucket(row.timestamp);
      const key = `${day}__${shift}`;
      groups.set(key, [...(groups.get(key) || []), row.value]);
    });

    return Array.from(groups.entries()).map(([key, values]) => {
      const [day, shift] = key.split('__');
      const avgWaitTime = average(values);
      const variance = avgWaitTime !== 0
        ? (standardDeviation(values) / Math.abs(avgWaitTime)) * 100
        : 0;

      return {
        department: day,
        shift,
        avgWaitTime,
        variance: parseFloat(variance.toFixed(1)),
      };
    });
  };

  // Real crossed Gage R&R from a study the user enters (parts × operators × trials).
  const handleGageResult = (study: GageRRResult) => {
    const grand = study.operatorMeans.reduce((sum, o) => sum + o.mean, 0) / study.operatorMeans.length;
    setMSAResults({
      gageRR: parseFloat(study.gageRRPct.toFixed(1)),
      repeatability: parseFloat(study.repeatabilityPct.toFixed(1)),
      reproducibility: parseFloat(study.reproducibilityPct.toFixed(1)),
      partVariation: parseFloat(study.partToPartPct.toFixed(1)),
      ndc: study.ndc,
      operators: study.operatorMeans.map((o) => ({
        name: o.operator,
        bias: parseFloat((o.mean - grand).toFixed(4)),
        variance: parseFloat(o.sd.toFixed(4)),
      })),
      study,
    });
    setHeaderMetrics((prev) => ({ ...prev, measurementReliability: parseFloat(study.gageRRPct.toFixed(1)) }));
  };

  const handleCalculateCapability = () => {
    if (!selectedKPI) {
      addToast('Please select a KPI or metric first', 'warning');
      setShowKPISelector(true);
      return;
    }
    const lsl = Number.isFinite(specLimits.lsl) ? specLimits.lsl : null;
    const usl = Number.isFinite(specLimits.usl) ? specLimits.usl : null;
    try {
      const c = processCapability(baselineValues, lsl, usl);
      const index = c.cpk ?? c.ppk ?? 0;
      const results: CapabilityResults = {
        cp: c.cp === null ? NaN : parseFloat(c.cp.toFixed(2)),
        cpk: c.cpk === null ? NaN : parseFloat(c.cpk.toFixed(2)),
        pp: c.pp === null ? NaN : parseFloat(c.pp.toFixed(2)),
        ppk: c.ppk === null ? NaN : parseFloat(c.ppk.toFixed(2)),
        sigmaLevel: parseFloat(c.sigmaLevel.toFixed(2)),
        dpmo: Math.round(c.expectedPpm),
        observedPpm: Math.round(c.observedPpm),
        yield: parseFloat(c.yieldPercent.toFixed(3)),
        n: c.n,
        status: index >= 1.33 ? 'capable' : index >= 1.0 ? 'marginal' : 'incapable'
      };
      setCapabilityResults(results);
      setHeaderMetrics((prev) => ({ ...prev, sigmaLevel: results.sigmaLevel }));
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Capability could not be calculated', 'warning');
    }
  };

  const handleRecalculateBaseline = () => {
    loadMeasureData();
    addToast('✅ Baseline recalculated with latest measurements', 'success');
  };

  const getCapabilityColor = (status: string) => {
    switch (status) {
      case 'capable': return 'text-emerald-600 bg-emerald-50 border-emerald-300';
      case 'marginal': return 'text-amber-600 bg-amber-50 border-amber-300';
      case 'incapable': return 'text-rose-600 bg-rose-50 border-rose-300';
      default: return 'text-slate-600 bg-slate-50 border-slate-300';
    }
  };

  const getQualityColor = (score: number) => {
    if (score >= 90) return 'text-emerald-600';
    if (score >= 75) return 'text-amber-600';
    return 'text-rose-600';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-50">
      {/* Measurement Intelligence Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Measurement Intelligence Hub</h2>
            <p className="text-sm text-slate-600 mt-1">Establish measurement credibility with statistical rigor</p>
          </div>
          <button
            onClick={() => setShowKPISelector(true)}
            className="px-4 py-2 rounded-lg font-semibold hover:shadow-lg transition-all bg-cyan-700 hover:bg-cyan-800 text-white"
          >
            <i className="ri-focus-3-line mr-2"></i>
            {selectedKPI ? 'Change KPI/Metric' : 'Select KPI/Metric'}
          </button>
        </div>

        {/* Live Data Sync KPI Cards */}
        <div className="grid grid-cols-8 gap-3">
          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center">
                <i className="ri-focus-3-line text-indigo-600"></i>
              </div>
              <span className="text-xs font-semibold text-slate-600">Primary CTQ</span>
            </div>
            <div className="text-lg font-bold text-slate-900">{headerMetrics.primaryCTQ}</div>
            <div className="text-xs text-slate-500 mt-1">
              <i className="ri-database-2-line mr-1"></i>
              {dataSource.name}
            </div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Baseline</div>
            <div className="text-2xl font-bold text-slate-900">{headerMetrics.baseline}</div>
            <div className="text-xs text-slate-500 mt-1">{selectedKPI?.unit || 'units'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Current</div>
            <div className="text-2xl font-bold text-teal-600">{headerMetrics.current}</div>
            <div className="text-xs text-slate-500 mt-1">{selectedKPI?.unit || 'units'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Target</div>
            <div className="text-2xl font-bold text-indigo-600">{headerMetrics.target}</div>
            <div className="text-xs text-slate-500 mt-1">{selectedKPI?.unit || 'units'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Gap to Target</div>
            <div className="text-2xl font-bold text-rose-600">{headerMetrics.gapPercent}%</div>
            <div className="text-xs text-rose-500 mt-1">{headerMetrics.current > headerMetrics.target ? 'Above target' : 'At or below target'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Data Quality</div>
            <div className="text-2xl font-bold text-emerald-600">{selectedKPI ? headerMetrics.dataQuality : '—'}</div>
            <div className="text-xs text-emerald-500 mt-1">{!selectedKPI ? 'Select a metric' : headerMetrics.dataQuality >= 90 ? 'Good' : headerMetrics.dataQuality >= 75 ? 'Fair' : 'Needs attention'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Gage R&amp;R</div>
            <div className="text-2xl font-bold text-blue-600">{headerMetrics.measurementReliability === null ? '—' : `${headerMetrics.measurementReliability}%`}</div>
            <div className="text-xs text-blue-500 mt-1">{headerMetrics.measurementReliability === null ? 'Run a study' : '% study variation'}</div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-600 mb-1">Sigma Level</div>
            <div className="text-2xl font-bold text-purple-600">{headerMetrics.sigmaLevel === null ? '—' : `${headerMetrics.sigmaLevel}σ`}</div>
            <div className="text-xs text-purple-500 mt-1">{headerMetrics.sigmaLevel === null ? 'Run capability' : 'Short-term (1.5σ shift)'}</div>
          </div>
        </div>

        {/* Baseline Synced Badge */}
        <div className="mt-3 flex items-center gap-2">
          <span className="px-3 py-1 bg-teal-100 text-teal-700 rounded-full text-xs font-bold">
            <i className="ri-check-line mr-1"></i>
            Baseline synced to Define Phase
          </span>
          <span className="text-xs text-slate-500">
            Last refresh: {new Date().toLocaleTimeString()}
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="border-b border-slate-200">
          <div className="flex space-x-1 px-6 overflow-x-auto">
            {[
              { id: 'overview', label: 'Overview', icon: 'ri-dashboard-3-line' },
              { id: 'data-hub', label: 'Data Intelligence', icon: 'ri-database-2-line' },
              { id: 'msa', label: 'MSA Lab', icon: 'ri-ruler-line' },
              { id: 'baseline', label: 'Baseline Performance', icon: 'ri-line-chart-line' },
              { id: 'capability', label: 'Process Capability', icon: 'ri-bar-chart-box-line' },
              { id: 'variability', label: 'Variability Engine', icon: 'ri-pie-chart-line' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActivePanel(tab.id as any)}
                className={`flex items-center space-x-2 px-6 py-4 font-semibold transition-all whitespace-nowrap ${
                  activePanel === tab.id
                    ? 'text-teal-600 border-b-2 border-teal-600'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <i className={`${tab.icon} text-lg`}></i>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="p-8">
          {/* Overview Panel */}
          {activePanel === 'overview' && (
            <div className="space-y-6">
              {/* Quick Actions */}
              <div className="grid grid-cols-3 gap-4">
                <button
                  onClick={() => setActivePanel('msa')}
                  className="p-6 bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl border-2 border-purple-200 hover:shadow-lg transition-all text-left"
                >
                  <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center mb-4">
                    <i className="ri-ruler-line text-purple-700 text-2xl"></i>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">Run MSA Study</h3>
                  <p className="text-sm text-slate-600">Validate measurement system reliability</p>
                </button>

                <button
                  onClick={handleCalculateCapability}
                  className="p-6 bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl border-2 border-teal-200 hover:shadow-lg transition-all text-left"
                >
                  <div className="w-12 h-12 bg-teal-100 rounded-lg flex items-center justify-center mb-4">
                    <i className="ri-bar-chart-box-line text-teal-700 text-2xl"></i>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">Calculate Capability</h3>
                  <p className="text-sm text-slate-600">Assess process capability indices</p>
                </button>

                <button
                  onClick={handleRecalculateBaseline}
                  className="p-6 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-xl border-2 border-blue-200 hover:shadow-lg transition-all text-left"
                >
                  <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
                    <i className="ri-refresh-line text-blue-700 text-2xl"></i>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">Recalculate Baseline</h3>
                  <p className="text-sm text-slate-600">Update with latest measurements</p>
                </button>
              </div>

              {/* Measurement System Status */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h3 className="text-lg font-bold text-slate-900 mb-4">Measurement System Status</h3>
                <div className="grid grid-cols-4 gap-4">
                  <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-slate-700">Gage R&amp;R</span>
                      <i className="ri-check-line text-emerald-600"></i>
                    </div>
                    <div className="text-2xl font-bold text-emerald-600">{msaResults?.gageRR?.toFixed(1) ?? '--'}%</div>
                    <div className="text-xs text-emerald-600 mt-1">{msaResults ? (msaResults.gageRR < 10 ? 'Excellent' : msaResults.gageRR < 30 ? 'Acceptable' : 'Needs work') : 'Run MSA study'}</div>
                  </div>

                  <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-slate-700">Repeatability</span>
                      <i className="ri-check-line text-blue-600"></i>
                    </div>
                    <div className="text-2xl font-bold text-blue-600">{msaResults?.repeatability?.toFixed(1) ?? '--'}%</div>
                    <div className="text-xs text-blue-600 mt-1">{msaResults ? 'Observed equipment variation' : 'Awaiting study'}</div>
                  </div>

                  <div className="p-4 bg-purple-50 rounded-lg border border-purple-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-slate-700">Reproducibility</span>
                      <i className="ri-check-line text-purple-600"></i>
                    </div>
                    <div className="text-2xl font-bold text-purple-600">{msaResults?.reproducibility?.toFixed(1) ?? '--'}%</div>
                    <div className="text-xs text-purple-600 mt-1">{msaResults ? 'Observed operator variation' : 'Awaiting study'}</div>
                  </div>

                  <div className="p-4 bg-teal-50 rounded-lg border border-teal-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-slate-700">NDC</span>
                      <i className="ri-check-line text-teal-600"></i>
                    </div>
                    <div className="text-2xl font-bold text-teal-600">{msaResults?.ndc ?? '--'}</div>
                    <div className="text-xs text-teal-600 mt-1">{msaResults ? (msaResults.ndc >= 5 ? 'Adequate discrimination' : 'Low discrimination') : 'Awaiting study'}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Data Intelligence Hub Panel */}
          {activePanel === 'data-hub' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                {/* Dataset Information */}
                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h3 className="text-lg font-bold text-slate-900 mb-4">Dataset Information</h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-700">Data Source</span>
                      <span className="font-semibold text-slate-900">{dataSource.name}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-700">Source Type</span>
                      <span className="font-semibold text-slate-900">{dataSource.type}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-700">Total Records</span>
                      <span className="font-semibold text-slate-900">{dataSource.records.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-700">Total Columns</span>
                      <span className="font-semibold text-slate-900">{dataSource.columns}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-700">Last Sync</span>
                      <span className="font-semibold text-slate-900">{new Date(dataSource.lastSync).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                {/* Automated Data Diagnostics */}
                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h3 className="text-lg font-bold text-slate-900 mb-4">Automated Diagnostics</h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-amber-50 rounded-lg border border-amber-200">
                      <span className="text-sm text-slate-700">Missing Values</span>
                      <span className="font-bold text-amber-600">{dataDiagnostics.missingValues}%</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                      <span className="text-sm text-slate-700">Duplicate Records</span>
                      <span className="font-bold text-emerald-600">{dataDiagnostics.duplicates}%</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-rose-50 rounded-lg border border-rose-200">
                      <span className="text-sm text-slate-700">Outliers Detected</span>
                      <span className="font-bold text-rose-600">{dataDiagnostics.outliers}%</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-blue-50 rounded-lg border border-blue-200">
                      <span className="text-sm text-slate-700">Skewness</span>
                      <span className="font-bold text-blue-600">{dataDiagnostics.skewness}</span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-purple-50 rounded-lg border border-purple-200">
                      <span className="text-sm text-slate-700">Timestamp Gaps</span>
                      <span className="font-bold text-purple-600">{dataDiagnostics.timestampGaps}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Data Quality Score */}
              <div className="bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl border-2 border-teal-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Data Quality Score</h3>
                  <div className="text-4xl font-bold text-teal-600">{dataQuality.overall}</div>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-3 mb-4">
                  <div 
                    className="bg-gradient-to-r from-teal-600 to-emerald-600 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${dataQuality.overall}%` }}
                  ></div>
                </div>
                <div className="grid grid-cols-5 gap-3">
                  {Object.entries(dataQuality).filter(([key]) => key !== 'overall').map(([key, value]) => (
                    <div key={key} className="text-center">
                      <div className="text-xs text-slate-600 mb-1 capitalize">{key}</div>
                      <div className={`text-lg font-bold ${getQualityColor(value)}`}>{value}%</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI Insight */}
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-indigo-200 p-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <i className="ri-brain-line text-indigo-700 text-2xl"></i>
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 mb-2">Sigma AI – Data Diagnostics</h4>
                    <p className="text-sm text-slate-700">
                      Data completeness is {dataQuality.completeness}%, with {dataDiagnostics.outliers}% of rows showing outlier behavior and {dataDiagnostics.missingValues}% of fields missing. 
                      The current source looks strongest when refreshed frequently and weakest where gaps cluster in the selected dataset. 
                      Prioritize the fields behind the highest missing-value and skewness signals before relying on downstream capability results.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MSA Lab Panel */}
          {activePanel === 'msa' && (
            <div className="space-y-6">
              {!selectedKPI ? (
                <div className="text-center py-12 bg-slate-50 rounded-xl border-2 border-dashed border-slate-300">
                  <i className="ri-focus-3-line text-6xl text-slate-400 mb-4"></i>
                  <h3 className="text-xl font-bold text-slate-900 mb-2">Select KPI/Metric First</h3>
                  <p className="text-slate-600 mb-6">Choose a measurement to validate with MSA study</p>
                  <button
                    onClick={() => setShowKPISelector(true)}
                    className="px-6 py-3 bg-teal-600 text-white rounded-lg font-semibold hover:bg-teal-700 transition-colors"
                  >
                    <i className="ri-focus-3-line mr-2"></i>
                    Select KPI/Metric
                  </button>
                </div>
              ) : !msaResults ? (
                <GageRRStudy onResult={handleGageResult} />
              ) : (
                <div className="space-y-6">
                  {/* MSA Results Header */}
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl border-2 border-purple-200 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xl font-bold text-slate-900 mb-1">Gage R&amp;R: {selectedKPI.name}</h3>
                        <p className="text-sm text-slate-600">
                          {msaResults.study
                            ? `Crossed ANOVA · ${msaResults.study.parts} parts × ${msaResults.study.operators} operators × ${msaResults.study.trials} trials · % of study variation`
                            : 'Measurement System Analysis'}
                        </p>
                        <button type="button" onClick={() => setMSAResults(null)} className="mt-2 text-xs font-medium text-cyan-700 hover:text-cyan-900 cursor-pointer">
                          Enter a new study
                        </button>
                      </div>
                      <span className={`px-4 py-2 rounded-full text-sm font-bold ${
                        msaResults.gageRR < 10 ? 'bg-emerald-600 text-white' :
                        msaResults.gageRR < 30 ? 'bg-amber-600 text-white' :
                        'bg-rose-600 text-white'
                      }`}>
                        {msaResults.gageRR < 10 ? 'ACCEPTABLE' : msaResults.gageRR < 30 ? 'MARGINAL' : 'UNACCEPTABLE'}
                      </span>
                    </div>
                  </div>

                  {/* Variance Components */}
                  <div className="grid grid-cols-4 gap-4">
                    <div className={`p-6 rounded-xl border-2 ${
                      msaResults.gageRR < 10 ? 'bg-emerald-50 border-emerald-300' :
                      msaResults.gageRR < 30 ? 'bg-amber-50 border-amber-300' :
                      'bg-rose-50 border-rose-300'
                    }`}>
                      <div className="text-sm font-medium text-slate-700 mb-2">Gage R&amp;R</div>
                      <div className={`text-4xl font-bold mb-1 ${
                        msaResults.gageRR < 10 ? 'text-emerald-600' :
                        msaResults.gageRR < 30 ? 'text-amber-600' :
                        'text-rose-600'
                      }`}>{msaResults.gageRR}%</div>
                      <div className="text-xs text-slate-600">Total measurement variation</div>
                    </div>

                    <div className="p-6 bg-blue-50 rounded-xl border-2 border-blue-300">
                      <div className="text-sm font-medium text-slate-700 mb-2">Repeatability</div>
                      <div className="text-4xl font-bold text-blue-600 mb-1">{msaResults.repeatability}%</div>
                      <div className="text-xs text-slate-600">Equipment variation</div>
                    </div>

                    <div className="p-6 bg-purple-50 rounded-xl border-2 border-purple-300">
                      <div className="text-sm font-medium text-slate-700 mb-2">Reproducibility</div>
                      <div className="text-4xl font-bold text-purple-600 mb-1">{msaResults.reproducibility}%</div>
                      <div className="text-xs text-slate-600">Operator variation</div>
                    </div>

                    <div className="p-6 bg-teal-50 rounded-xl border-2 border-teal-300">
                      <div className="text-sm font-medium text-slate-700 mb-2">Part Variation</div>
                      <div className="text-4xl font-bold text-teal-600 mb-1">{msaResults.partVariation}%</div>
                      <div className="text-xs text-slate-600">True process variation</div>
                    </div>
                  </div>

                  {/* Variance Contribution Chart */}
                  <div className="bg-white rounded-xl border border-slate-200 p-6">
                    <h3 className="text-lg font-bold text-slate-900 mb-4">Variance Contribution</h3>
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={[
                        { component: 'Repeatability', value: msaResults.repeatability },
                        { component: 'Reproducibility', value: msaResults.reproducibility },
                        { component: 'Part Variation', value: msaResults.partVariation }
                      ]}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="component" stroke="#64748b" style={{ fontSize: '12px' }} />
                        <YAxis stroke="#64748b" style={{ fontSize: '12px' }} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: '#fff', 
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            fontSize: '12px'
                          }}
                        />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                          {[0, 1, 2].map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={index === 0 ? '#3b82f6' : index === 1 ? '#a855f7' : '#14b8a6'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Operator Performance */}
                  <div className="bg-white rounded-xl border border-slate-200 p-6">
                    <h3 className="text-lg font-bold text-slate-900 mb-4">Operators</h3>
                    <div className="space-y-3">
                      {msaResults.operators.map((op, idx) => (
                        <div key={idx} className="flex items-center justify-between p-4 bg-slate-50 rounded-lg">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center font-bold text-indigo-700">
                              {op.name.slice(0, 2)}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900">{op.name}</div>
                              <div className="text-sm text-slate-600">Mean vs all operators: {op.bias > 0 ? '+' : ''}{op.bias} · Standard deviation: {op.variance}</div>
                            </div>
                          </div>

                        </div>
                      ))}
                    </div>
                  </div>

                  {msaResults.study && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
                        <h3 className="text-base font-semibold text-slate-900 mb-3">Variance components</h3>
                        <table className="w-full text-sm">
                          <thead><tr className="text-left text-slate-500 border-b border-slate-200"><th className="py-2 pr-2 font-medium">Source</th><th className="py-2 px-2 font-medium text-right">Variance</th><th className="py-2 px-2 font-medium text-right">% Contribution</th><th className="py-2 pl-2 font-medium text-right">% Study var</th></tr></thead>
                          <tbody>
                            {msaResults.study.components.map((c) => (
                              <tr key={c.source} className="border-b border-slate-100 last:border-0">
                                <td className="py-1.5 pr-2 text-slate-800">{c.source}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{c.variance.toPrecision(4)}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{c.contributionPct.toFixed(2)}</td>
                                <td className="py-1.5 pl-2 text-right tabular-nums">{c.studyVarPct.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
                        <h3 className="text-base font-semibold text-slate-900 mb-1">ANOVA</h3>
                        <p className="text-xs text-slate-500 mb-3">
                          Part × Operator interaction p = {msaResults.study.interactionPValue.toFixed(3)}
                          {msaResults.study.interactionIncluded ? ' (kept in the model)' : ' (above 0.05, pooled into repeatability)'}
                        </p>
                        <table className="w-full text-sm">
                          <thead><tr className="text-left text-slate-500 border-b border-slate-200"><th className="py-2 pr-2 font-medium">Source</th><th className="py-2 px-2 font-medium text-right">DF</th><th className="py-2 px-2 font-medium text-right">SS</th><th className="py-2 px-2 font-medium text-right">MS</th><th className="py-2 px-2 font-medium text-right">F</th><th className="py-2 pl-2 font-medium text-right">p</th></tr></thead>
                          <tbody>
                            {msaResults.study.anova.map((r) => (
                              <tr key={r.source} className="border-b border-slate-100 last:border-0">
                                <td className="py-1.5 pr-2 text-slate-800">{r.source}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{r.df}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{r.ss.toPrecision(4)}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{r.ms.toPrecision(4)}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{r.f === null ? '' : r.f.toFixed(2)}</td>
                                <td className="py-1.5 pl-2 text-right tabular-nums">{r.p === null ? '' : r.p < 0.001 ? '<0.001' : r.p.toFixed(3)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* NDC Score */}
                  <div className="bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl border-2 border-teal-200 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">Number of Distinct Categories (NDC)</h3>
                        <p className="text-sm text-slate-600">Ability to distinguish between different parts</p>
                      </div>
                      <div className="text-5xl font-bold text-teal-600">{msaResults.ndc}</div>
                    </div>
                    <div className={`p-4 rounded-lg ${
                      msaResults.ndc >= 5 ? 'bg-emerald-100 border border-emerald-300' : 'bg-rose-100 border border-rose-300'
                    }`}>
                      <p className={`text-sm font-medium ${msaResults.ndc >= 5 ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {msaResults.ndc >= 5
                          ? '✓ Measurement system can adequately distinguish between different parts (NDC ≥ 5)'
                          : '✗ Measurement system cannot adequately distinguish between parts (NDC < 5)'}
                      </p>
                    </div>
                  </div>

                  {/* AI Insight */}
                  <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-indigo-200 p-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        <i className="ri-brain-line text-indigo-700 text-2xl"></i>
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 mb-2">Interpretation</h4>
                        <p className="text-sm text-slate-700">
                          {msaResults.gageRR < 10
                            ? `The measurement system accounts for ${msaResults.gageRR}% of the study variation (under 10%), which AIAG guidance treats as acceptable.`
                            : msaResults.gageRR <= 30
                            ? `The measurement system accounts for ${msaResults.gageRR}% of the study variation (10–30%). AIAG guidance treats this as marginal: acceptable for some uses depending on cost and importance.`
                            : `The measurement system accounts for ${msaResults.gageRR}% of the study variation (over 30%), which AIAG guidance treats as unacceptable. Reduce ${msaResults.repeatability >= msaResults.reproducibility ? 'repeatability error (the gauge or method itself)' : 'reproducibility error (differences between operators)'} first.`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Baseline Performance Panel */}
          {activePanel === 'baseline' && (
            <div className="space-y-6">
              {/* Statistical Summary */}
              <div className="grid grid-cols-6 gap-4">
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Mean</div>
                  <div className="text-2xl font-bold text-slate-900">{baselineStats.mean.toFixed(1)}</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Median</div>
                  <div className="text-2xl font-bold text-slate-900">{baselineStats.median.toFixed(1)}</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Std Dev</div>
                  <div className="text-2xl font-bold text-indigo-600">{baselineStats.stdDev.toFixed(1)}</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Variance</div>
                  <div className="text-2xl font-bold text-purple-600">{baselineStats.variance.toFixed(1)}</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Q1</div>
                  <div className="text-2xl font-bold text-teal-600">{baselineStats.q1.toFixed(1)}</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-4">
                  <div className="text-xs text-slate-600 mb-1">Q3</div>
                  <div className="text-2xl font-bold text-teal-600">{baselineStats.q3.toFixed(1)}</div>
                </div>
              </div>

              {/* Control Chart */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Control Chart (I-MR)</h3>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Auto-detected chart type</span>
                    <button
                      onClick={handleRecalculateBaseline}
                      className="px-3 py-1 bg-teal-100 text-teal-700 rounded-lg text-xs font-semibold hover:bg-teal-200 transition-colors"
                    >
                      <i className="ri-refresh-line mr-1"></i>
                      Recalculate
                    </button>
                  </div>
                </div>

                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={baselineData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" stroke="#64748b" style={{ fontSize: '11px' }} />
                    <YAxis stroke="#64748b" style={{ fontSize: '11px' }} />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#fff', 
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px'
                      }}
                    />
                    <Line type="monotone" dataKey="ucl" stroke="#ef4444" strokeDasharray="5 5" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="mean" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="lcl" stroke="#10b981" strokeDasharray="5 5" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="value" stroke="#14b8a6" strokeWidth={3} dot={{ fill: '#14b8a6', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>

                <div className="mt-4 flex items-center justify-center gap-6 text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-0.5 bg-rose-500"></div>
                    <span className="text-slate-600">UCL: {baselineStats.controlLimits.ucl.toFixed(1)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-0.5 bg-blue-500"></div>
                    <span className="text-slate-600">Mean: {baselineStats.mean.toFixed(1)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-0.5 bg-emerald-500"></div>
                    <span className="text-slate-600">LCL: {baselineStats.controlLimits.lcl.toFixed(1)}</span>
                  </div>
                </div>
              </div>

              {/* DPMO Calculator */}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-gradient-to-br from-rose-50 to-red-50 rounded-xl border-2 border-rose-200 p-6">
                  <div className="text-sm font-medium text-slate-700 mb-2">DPMO</div>
                  <div className="text-4xl font-bold text-rose-600 mb-1">{capabilityResults ? capabilityResults.dpmo.toLocaleString() : '--'}</div>
                  <div className="text-xs text-slate-600">Expected per million (normal model)</div>
                </div>

                <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-xl border-2 border-amber-200 p-6">
                  <div className="text-sm font-medium text-slate-700 mb-2">Defect Rate</div>
                  <div className="text-4xl font-bold text-amber-600 mb-1">{capabilityResults ? `${(100 - capabilityResults.yield).toFixed(2)}%` : '--'}</div>
                  <div className="text-xs text-slate-600">Out of specification</div>
                </div>

                <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl border-2 border-emerald-200 p-6">
                  <div className="text-sm font-medium text-slate-700 mb-2">Observed out of spec</div>
                  <div className="text-4xl font-bold text-emerald-600 mb-1">{capabilityResults?.observedPpm !== undefined ? capabilityResults.observedPpm.toLocaleString() : '--'}</div>
                  <div className="text-xs text-slate-600">Parts per million in your data</div>
                </div>
              </div>
            </div>
          )}

          {/* Process Capability Panel */}
          {activePanel === 'capability' && (
            <div className="space-y-6">
              {!capabilityResults ? (
                <div className="text-center py-12">
                  <div className="w-20 h-20 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <i className="ri-bar-chart-box-line text-teal-600 text-4xl"></i>
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 mb-2">Calculate Process Capability</h3>
                  <p className="text-slate-600 mb-6">Assess if your process can meet specifications</p>
                  
                  {/* Spec Limits Input */}
                  <div className="max-w-md mx-auto mb-6">
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">LSL</label>
                        <input
                          type="number"
                          value={Number.isFinite(specLimits.lsl) ? specLimits.lsl : ''}
                          onChange={(e) => setSpecLimits({ ...specLimits, lsl: parseFloat(e.target.value) })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Target</label>
                        <input
                          type="number"
                          value={Number.isFinite(specLimits.target) ? specLimits.target : ''}
                          onChange={(e) => setSpecLimits({ ...specLimits, target: parseFloat(e.target.value) })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">USL</label>
                        <input
                          type="number"
                          value={Number.isFinite(specLimits.usl) ? specLimits.usl : ''}
                          onChange={(e) => setSpecLimits({ ...specLimits, usl: parseFloat(e.target.value) })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleCalculateCapability}
                    className="px-6 py-3 bg-teal-600 text-white rounded-lg font-semibold hover:bg-teal-700 transition-colors"
                  >
                    <i className="ri-calculator-line mr-2"></i>
                    Calculate Capability
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Capability Status */}
                  <div className={`rounded-xl border-2 p-6 ${getCapabilityColor(capabilityResults.status)}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-2xl font-bold mb-1">
                          {capabilityResults.status === 'capable' ? 'Process is Capable' :
                           capabilityResults.status === 'marginal' ? 'Process is Marginal' :
                           'Process is Incapable'}
                        </h3>
                        <p className="text-sm">
                          {capabilityResults.status === 'capable' ? 'Process can consistently meet specifications' :
                           capabilityResults.status === 'marginal' ? 'Process barely meets specifications' :
                           'Process cannot meet specifications consistently'}
                        </p>
                      </div>
                      <div className="text-6xl font-bold">
                        {capabilityResults.cpk}
                      </div>
                    </div>
                  </div>

                  {/* Capability Indices */}
                  <div className="grid grid-cols-4 gap-4">
                    <div className="bg-white rounded-lg border border-slate-200 p-6">
                      <div className="text-sm text-slate-600 mb-1">Cp</div>
                      <div className="text-3xl font-bold text-slate-900 mb-1">{Number.isFinite(capabilityResults.cp) ? capabilityResults.cp : '—'}</div>
                      <div className="text-xs text-slate-600">Within-process (MR̄/1.128)</div>
                    </div>

                    <div className="bg-white rounded-lg border border-slate-200 p-6">
                      <div className="text-sm text-slate-600 mb-1">Cpk</div>
                      <div className="text-3xl font-bold text-teal-600 mb-1">{Number.isFinite(capabilityResults.cpk) ? capabilityResults.cpk : '—'}</div>
                      <div className="text-xs text-slate-600">Within, nearest spec</div>
                    </div>

                    <div className="bg-white rounded-lg border border-slate-200 p-6">
                      <div className="text-sm text-slate-600 mb-1">Pp</div>
                      <div className="text-3xl font-bold text-slate-900 mb-1">{Number.isFinite(capabilityResults.pp) ? capabilityResults.pp : '—'}</div>
                      <div className="text-xs text-slate-600">Overall (sample SD)</div>
                    </div>

                    <div className="bg-white rounded-lg border border-slate-200 p-6">
                      <div className="text-sm text-slate-600 mb-1">Ppk</div>
                      <div className="text-3xl font-bold text-slate-900 mb-1">{Number.isFinite(capabilityResults.ppk) ? capabilityResults.ppk : '—'}</div>
                      <div className="text-xs text-slate-600">Overall, nearest spec</div>
                    </div>
                  </div>

                  {/* Sigma Level & Yield */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl border-2 border-purple-200 p-6">
                      <div className="text-sm font-medium text-slate-700 mb-2">Sigma Level</div>
                      <div className="text-5xl font-bold text-purple-600 mb-1">{capabilityResults.sigmaLevel}σ</div>
                      <div className="text-xs text-slate-600">Short-term, 1.5σ shift convention</div>
                    </div>

                    <div className="bg-gradient-to-br from-rose-50 to-red-50 rounded-xl border-2 border-rose-200 p-6">
                      <div className="text-sm font-medium text-slate-700 mb-2">DPMO</div>
                      <div className="text-5xl font-bold text-rose-600 mb-1">{capabilityResults.dpmo.toLocaleString()}</div>
                      <div className="text-xs text-slate-600">Expected parts per million out of spec</div>
                    </div>

                    <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl border-2 border-emerald-200 p-6">
                      <div className="text-sm font-medium text-slate-700 mb-2">Yield</div>
                      <div className="text-5xl font-bold text-emerald-600 mb-1">{capabilityResults.yield}%</div>
                      <div className="text-xs text-slate-600">Within specification</div>
                    </div>
                  </div>

                  {/* AI Interpretation */}
                  <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-indigo-200 p-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        <i className="ri-brain-line text-indigo-700 text-2xl"></i>
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 mb-2">Interpretation</h4>
                        <p className="text-sm text-slate-700">
                          {capabilityResults.status === 'capable'
                            ? `Cpk ${capabilityResults.cpk} is at or above 1.33, the usual benchmark for a capable process. Capability assumes the process is stable, so confirm it on the control chart.`
                            : capabilityResults.status === 'marginal'
                            ? `Cpk ${capabilityResults.cpk} is between 1.0 and 1.33: the process fits inside the specification with little margin. ${Number.isFinite(capabilityResults.cp) && capabilityResults.cp - capabilityResults.cpk > 0.2 ? 'Cp is noticeably higher than Cpk, so centring the process would help.' : 'Reducing variation is the main lever.'}`
                            : `Cpk ${capabilityResults.cpk} is below 1.0: the process spread does not fit inside the specification. ${Number.isFinite(capabilityResults.cp) && capabilityResults.cp >= 1 ? 'Cp is at least 1, so the spread would fit if the process were centred.' : 'Variation needs to come down, or the specification reviewed.'}`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Variability & Segmentation Panel */}
          {activePanel === 'variability' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">Variability Heatmap</h3>
                <select
                  value={segmentBy}
                  onChange={(e) => setSegmentBy(e.target.value)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium"
                >
                  <option value="department">By Department</option>
                  <option value="shift">By Shift</option>
                  <option value="day">By Day of Week</option>
                  <option value="provider">By Provider</option>
                </select>
              </div>

              {/* Variability Heatmap */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <div className="grid grid-cols-4 gap-3">
                  {variabilityData.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-lg border-2 transition-all hover:shadow-lg cursor-pointer"
                      style={{
                        backgroundColor: `rgba(239, 68, 68, ${item.variance / 20})`,
                        borderColor: item.variance > 15 ? '#ef4444' : item.variance > 10 ? '#f59e0b' : '#10b981'
                      }}
                    >
                      <div className="font-semibold text-slate-900 mb-1">{item.department}</div>
                      <div className="text-xs text-slate-600 mb-2">{item.shift}</div>
                      <div className="text-lg font-bold text-slate-900">{item.avgWaitTime.toFixed(1)} {selectedKPI?.unit || 'units'}</div>
                      <div className="text-xs text-slate-600">Variance: {item.variance.toFixed(1)}%</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Legend */}
              <div className="flex items-center justify-center gap-6 text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 bg-emerald-500 rounded"></div>
                  <span className="text-slate-600">Low Variance (&lt;10%)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 bg-amber-500 rounded"></div>
                  <span className="text-slate-600">Medium Variance (10-15%)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 bg-rose-500 rounded"></div>
                  <span className="text-slate-600">High Variance (&gt;15%)</span>
                </div>
              </div>

              {/* Top Variability Sources */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h3 className="text-lg font-bold text-slate-900 mb-4">Top Variability Sources</h3>
                <div className="space-y-3">
                  {variabilityData
                    .sort((a, b) => b.variance - a.variance)
                    .slice(0, 5)
                    .map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                        <div>
                          <div className="font-semibold text-slate-900">{item.department} - {item.shift}</div>
                          <div className="text-sm text-slate-600">Avg: {item.avgWaitTime.toFixed(1)} min</div>
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-bold text-rose-600">{item.variance.toFixed(1)}%</div>
                          <div className="text-xs text-slate-600">Variance</div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* AI Insight */}
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl border border-indigo-200 p-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <i className="ri-brain-line text-indigo-700 text-2xl"></i>
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 mb-2">Sigma AI – Variability Analysis</h4>
                    <p className="text-sm text-slate-700">
                      {variabilityData.length > 0
                        ? `${variabilityData.slice().sort((a, b) => b.variance - a.variance)[0].department} shows the highest variability during the ${variabilityData.slice().sort((a, b) => b.variance - a.variance)[0].shift.toLowerCase()} period. This gives you a concrete place to start the Analyze phase: compare staffing, throughput, and case mix around that segment first.`
                        : 'Run baseline analysis on a live metric to surface where variability is actually concentrated before drawing conclusions.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* KPI Selector Modal */}
      {showKPISelector && organization?.id && (
        <KPISelector
          organizationId={organization.id}
          selectedKPI={selectedKPI}
          onKPIChange={(kpi) => {
            if (kpi) {
              setSelectedKPI({
                ...kpi,
                type: Object.prototype.hasOwnProperty.call(kpi, 'frequency') ? 'kpi' : 'metric'
              });
            }
          }}
          onClose={() => setShowKPISelector(false)}
        />
      )}

      {toast && (
        <div
          role={toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status'}
          className={`fixed bottom-6 right-6 z-50 max-w-sm px-4 py-3 rounded-lg shadow-lg text-sm font-medium border ${
            toast.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : toast.type === 'error' ? 'bg-rose-50 text-rose-800 border-rose-200'
              : toast.type === 'warning' ? 'bg-amber-50 text-amber-900 border-amber-200'
              : 'bg-white text-slate-800 border-slate-200'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
