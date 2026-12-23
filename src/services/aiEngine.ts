import { supabase } from '../lib/supabase';
import { olsRegression } from './regression';
import {
  buildPredictiveAlertEvaluationEvent,
  persistAIEvaluationEvent,
} from './aiEvaluationRegistry';

export interface PredictiveAlert {
  id: string;
  type: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  predictedDate: string;
  daysUntil: number;
  confidence: number;
  category: string;
  metricId?: string;
  /** What the alert rests on, e.g. "24 readings, trend fit 81%". */
  basis?: string;
  actions: string[];
}

export interface Recommendation {
  id: string;
  title: string;
  description: string;
  priority: number;
  effort: 'Low' | 'Medium' | 'High';
  impact: string;
  expectedBenefit: string;
  timeframe: string;
  confidence: number;
  basis?: string;
  actions: string[];
}

export interface Pattern {
  type: 'trend' | 'seasonal' | 'anomaly' | 'correlation';
  description: string;
  confidence: number;
  basis?: string;
  period?: number;
  data: any[];
}

// Advanced Statistical Methods for Forecasting
interface ForecastPoint {
  date: string;
  value: number;
  confidence_lower: number;
  confidence_upper: number;
  trend: number;
  seasonal: number;
}

interface ForecastValidation {
  sample_size: number;
  mape: number;
  directional_accuracy: number;
  realized_label: 'Validated' | 'Mixed' | 'Weak';
}

interface AdvancedForecast {
  method: 'sma' | 'ema' | 'exponential_smoothing' | 'seasonal';
  forecast: ForecastPoint[];
  accuracy: number;
  trend_strength: number;
  seasonality_detected: boolean;
  outliers: number[];
  validation: ForecastValidation;
}

// Helper function for linear regression
function linearRegression(data: number[]): { slope: number; intercept: number } {
  const n = data.length;
  const indices = Array.from({ length: n }, (_, i) => i);
  
  const sumX = indices.reduce((a, b) => a + b, 0);
  const sumY = data.reduce((a, b) => a + b, 0);
  const sumXY = indices.reduce((sum, x, i) => sum + x * data[i], 0);
  const sumXX = indices.reduce((sum, x) => sum + x * x, 0);
  
  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;
  
  return { slope, intercept };
}


// Helper function for seasonality detection (boolean version)

// Simple Moving Average
function calculateSMA(data: number[], period: number): number[] {
  const sma: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(data[i]);
    } else {
      const sum = data.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
      sma.push(sum / period);
    }
  }
  return sma;
}

// Exponential Moving Average
function calculateEMA(data: number[], period: number): number[] {
  const ema: number[] = [];
  const multiplier = 2 / (period + 1);
  
  // First EMA is SMA
  const firstSMA = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  ema.push(firstSMA);
  
  for (let i = 1; i < data.length; i++) {
    const currentEMA = (data[i] - ema[i - 1]) * multiplier + ema[i - 1];
    ema.push(currentEMA);
  }
  
  return ema;
}

// Exponential Smoothing with Trend (Holt's Method)
function exponentialSmoothing(data: number[], alpha: number = 0.3, beta: number = 0.1): { level: number[]; trend: number[] } {
  const level: number[] = [data[0]];
  const trend: number[] = [data[1] - data[0]];
  
  for (let i = 1; i < data.length; i++) {
    const newLevel = alpha * data[i] + (1 - alpha) * (level[i - 1] + trend[i - 1]);
    const newTrend = beta * (newLevel - level[i - 1]) + (1 - beta) * trend[i - 1];
    level.push(newLevel);
    trend.push(newTrend);
  }
  
  return { level, trend };
}

// Detect Seasonality (component version)
function detectSeasonality(data: number[], period: number = 7): { seasonal: number[]; strength: number } {
  if (data.length < period * 2) {
    return { seasonal: new Array(data.length).fill(0), strength: 0 };
  }
  
  const seasonal: number[] = [];
  const cycles = Math.floor(data.length / period);
  
  // Calculate average for each position in the cycle
  for (let i = 0; i < period; i++) {
    let sum = 0;
    let count = 0;
    for (let j = 0; j < cycles; j++) {
      const index = j * period + i;
      if (index < data.length) {
        sum += data[index];
        count++;
      }
    }
    seasonal.push(sum / count);
  }
  
  // Normalize seasonal factors
  const seasonalMean = seasonal.reduce((a, b) => a + b, 0) / seasonal.length;
  const normalizedSeasonal = seasonal.map(s => s - seasonalMean);
  
  // Calculate seasonality strength
  const variance = data.reduce((sum, val) => sum + Math.pow(val - seasonalMean, 2), 0) / data.length;
  const seasonalVariance = normalizedSeasonal.reduce((sum, val) => sum + Math.pow(val, 2), 0) / normalizedSeasonal.length;
  const strength = Math.min(seasonalVariance / (variance || 1), 1);
  
  // Extend seasonal pattern to match data length
  const extendedSeasonal: number[] = [];
  for (let i = 0; i < data.length; i++) {
    extendedSeasonal.push(normalizedSeasonal[i % period]);
  }
  
  return { seasonal: extendedSeasonal, strength };
}

// Detect Outliers using IQR method
function detectOutliers(data: number[]): number[] {
  const sorted = [...data].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  const lowerBound = q1 - 1.5 * iqr;
  const upperBound = q3 + 1.5 * iqr;
  
  const outlierIndices: number[] = [];
  data.forEach((value, index) => {
    if (value < lowerBound || value > upperBound) {
      outlierIndices.push(index);
    }
  });
  
  return outlierIndices;
}

// Calculate Trend Strength
function calculateTrendStrength(data: number[]): number {
  if (data.length < 2) return 0;
  
  const n = data.length;
  const xMean = (n - 1) / 2;
  const yMean = data.reduce((a, b) => a + b, 0) / n;
  
  let numerator = 0;
  let denominator = 0;
  
  for (let i = 0; i < n; i++) {
    numerator += (i - xMean) * (data[i] - yMean);
    denominator += Math.pow(i - xMean, 2);
  }
  
  const slope = numerator / denominator;
  const yVariance = data.reduce((sum, val) => sum + Math.pow(val - yMean, 2), 0) / n;
  const trendVariance = Math.pow(slope, 2) * denominator / n;
  
  return Math.min(trendVariance / (yVariance || 1), 1);
}

// Calculate Confidence Intervals
function calculateConfidenceInterval(data: number[], forecast: number, confidenceLevel: number = 0.95): { lower: number; upper: number } {
  const mean = data.reduce((a, b) => a + b, 0) / data.length;
  const variance = data.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / data.length;
  const stdDev = Math.sqrt(variance);
  
  // Z-score for 95% confidence
  const zScore = confidenceLevel === 0.95 ? 1.96 : 2.576;
  const margin = zScore * stdDev;
  
  return {
    lower: Math.max(0, forecast - margin),
    upper: forecast + margin
  };
}

function projectNextValue(
  values: number[],
  method: 'sma' | 'ema' | 'exponential_smoothing' | 'seasonal'
): number {
  if (values.length === 0) return 0;
  if (values.length < 2) return values[values.length - 1] ?? 0;

  switch (method) {
    case 'sma': {
      const sma = calculateSMA(values, Math.min(7, values.length));
      const lastValue = sma[sma.length - 1] ?? values[values.length - 1];
      const priorValue = sma[Math.max(0, sma.length - Math.min(7, sma.length))] ?? lastValue;
      const trend = (lastValue - priorValue) / Math.max(1, Math.min(7, sma.length) - 1);
      return lastValue + trend;
    }
    case 'ema': {
      const ema = calculateEMA(values, Math.min(14, values.length));
      const lastValue = ema[ema.length - 1] ?? values[values.length - 1];
      const priorValue = ema[Math.max(0, ema.length - Math.min(7, ema.length))] ?? lastValue;
      const trend = (lastValue - priorValue) / Math.max(1, Math.min(7, ema.length) - 1);
      return lastValue + trend;
    }
    case 'exponential_smoothing': {
      const { level, trend } = exponentialSmoothing(values);
      return (level[level.length - 1] ?? values[values.length - 1]) + (trend[trend.length - 1] ?? 0);
    }
    case 'seasonal': {
      const { level, trend } = exponentialSmoothing(values);
      const { seasonal } = detectSeasonality(values);
      const seasonalPeriod = Math.max(1, Math.min(7, seasonal.length || 1));
      const seasonalIndex = values.length % seasonalPeriod;
      return (level[level.length - 1] ?? values[values.length - 1]) + (trend[trend.length - 1] ?? 0) + (seasonal[seasonalIndex] ?? 0);
    }
  }
}

function backtestForecast(
  values: number[],
  method: 'sma' | 'ema' | 'exponential_smoothing' | 'seasonal'
): ForecastValidation {
  const validationWindow = Math.min(12, Math.max(4, Math.floor(values.length * 0.15)));
  const startIndex = Math.max(6, values.length - validationWindow);
  let mapeSum = 0;
  let directionalHits = 0;
  let samples = 0;

  for (let i = startIndex; i < values.length; i++) {
    const training = values.slice(0, i);
    const actual = values[i];
    if (training.length < 6 || !Number.isFinite(actual) || actual === 0) continue;

    const predicted = projectNextValue(training, method);
    const previous = training[training.length - 1];
    mapeSum += Math.abs((actual - predicted) / actual);

    const actualDirection = Math.sign(actual - previous);
    const predictedDirection = Math.sign(predicted - previous);
    if (actualDirection === predictedDirection || Math.abs(actual - previous) < 0.001) {
      directionalHits += 1;
    }
    samples += 1;
  }

  const mape = samples > 0 ? (mapeSum / samples) * 100 : 100;
  const directionalAccuracy = samples > 0 ? (directionalHits / samples) * 100 : 0;
  const realized_label =
    mape <= 18 && directionalAccuracy >= 70 ? 'Validated' :
    mape <= 30 && directionalAccuracy >= 55 ? 'Mixed' :
    'Weak';

  return {
    sample_size: samples,
    mape: Math.round(mape * 10) / 10,
    directional_accuracy: Math.round(directionalAccuracy),
    realized_label,
  };
}

// Generate Advanced Forecast
export async function generateAdvancedForecast(
  metricId: string,
  periods: number = 12,
  method: 'auto' | 'sma' | 'ema' | 'exponential_smoothing' | 'seasonal' = 'auto'
): Promise<AdvancedForecast> {
  try {
    // Fetch historical data
    const { data: historicalData, error } = await supabase
      .from('metric_data')
      .select('value, timestamp')
      .eq('metric_id', metricId)
      .order('timestamp', { ascending: true })
      .limit(90); // Last 90 data points

    if (error) throw error;
    if (!historicalData || historicalData.length < 10) {
      throw new Error('Insufficient historical data for forecasting');
    }

    const values = historicalData.map(d => d.value);
    const dates = historicalData.map(d => d.timestamp);
    
    // Detect outliers
    const outliers = detectOutliers(values);
    
    // Remove outliers for better forecasting
    const cleanedValues = values.filter((_, index) => !outliers.includes(index));
    
    // Detect seasonality
    const { seasonal, strength: seasonalityStrength } = detectSeasonality(cleanedValues);
    const seasonalityDetected = seasonalityStrength > 0.3;
    
    // Calculate trend strength
    const trendStrength = calculateTrendStrength(cleanedValues);
    
    // Choose best method based on data characteristics
    let selectedMethod = method;
    if (method === 'auto') {
      if (seasonalityDetected) {
        selectedMethod = 'seasonal';
      } else if (trendStrength > 0.5) {
        selectedMethod = 'exponential_smoothing';
      } else {
        selectedMethod = 'ema';
      }
    }
    
    // Generate forecast based on selected method
    let forecastValues: number[] = [];
    let trendValues: number[] = [];
    
    switch (selectedMethod) {
      case 'sma': {
        const sma = calculateSMA(cleanedValues, 7);
        const lastValue = sma[sma.length - 1];
        const trend = (sma[sma.length - 1] - sma[sma.length - 7]) / 7;
        
        for (let i = 1; i <= periods; i++) {
          forecastValues.push(lastValue + trend * i);
          trendValues.push(trend * i);
        }
        break;
      }
      
      case 'ema': {
        const ema = calculateEMA(cleanedValues, 14);
        const lastValue = ema[ema.length - 1];
        const trend = (ema[ema.length - 1] - ema[ema.length - 7]) / 7;
        
        for (let i = 1; i <= periods; i++) {
          forecastValues.push(lastValue + trend * i);
          trendValues.push(trend * i);
        }
        break;
      }
      
      case 'exponential_smoothing': {
        const { level, trend } = exponentialSmoothing(cleanedValues);
        const lastLevel = level[level.length - 1];
        const lastTrend = trend[trend.length - 1];
        
        for (let i = 1; i <= periods; i++) {
          forecastValues.push(lastLevel + lastTrend * i);
          trendValues.push(lastTrend * i);
        }
        break;
      }
      
      case 'seasonal': {
        const { level, trend } = exponentialSmoothing(cleanedValues);
        const lastLevel = level[level.length - 1];
        const lastTrend = trend[trend.length - 1];
        const seasonalPeriod = 7;
        
        for (let i = 1; i <= periods; i++) {
          const baseValue = lastLevel + lastTrend * i;
          const seasonalIndex = (cleanedValues.length + i - 1) % seasonalPeriod;
          const seasonalFactor = seasonal[seasonalIndex] || 0;
          forecastValues.push(baseValue + seasonalFactor);
          trendValues.push(lastTrend * i);
        }
        break;
      }
    }
    
    // Generate forecast points with confidence intervals
    const lastDate = new Date(dates[dates.length - 1]);
    const forecast: ForecastPoint[] = forecastValues.map((value, index) => {
      const forecastDate = new Date(lastDate);
      forecastDate.setDate(forecastDate.getDate() + (index + 1));
      
      const { lower, upper } = calculateConfidenceInterval(cleanedValues, value);
      
      return {
        date: forecastDate.toISOString().split('T')[0],
        value: Math.round(value * 100) / 100,
        confidence_lower: Math.round(lower * 100) / 100,
        confidence_upper: Math.round(upper * 100) / 100,
        trend: Math.round(trendValues[index] * 100) / 100,
        seasonal: seasonalityDetected ? Math.round(seasonal[index % seasonal.length] * 100) / 100 : 0
      };
    });
    
    // Calculate forecast accuracy (using MAPE on historical data)
    let mape = 0;
    if (selectedMethod !== 'auto') {
      const predictions = selectedMethod === 'sma' 
        ? calculateSMA(cleanedValues, 7)
        : calculateEMA(cleanedValues, 14);
      
      let errorSum = 0;
      for (let i = 7; i < cleanedValues.length; i++) {
        errorSum += Math.abs((cleanedValues[i] - predictions[i]) / cleanedValues[i]);
      }
      mape = (errorSum / (cleanedValues.length - 7)) * 100;
    }
    
    const accuracy = Math.max(0, Math.min(100, 100 - mape));
    const validation = backtestForecast(cleanedValues, selectedMethod as AdvancedForecast['method']);
    
    return {
      method: selectedMethod as any,
      forecast,
      accuracy: Math.round(accuracy),
      trend_strength: Math.round(trendStrength * 100) / 100,
      seasonality_detected: seasonalityDetected,
      outliers,
      validation,
    };
    
  } catch (error) {
    console.error('Error generating advanced forecast:', error);
    throw error;
  }
}

// ─── Insights from the organization's own data ──────────────────────────────
//
// Everything below is computed from metric readings, data quality checks and
// project dates. No costs, deadlines or confidence figures are invented: a
// trend's "confidence" is how well a straight line fits it (R² × 100), and
// each item carries a `basis` saying what it rests on.

const DAY_MS = 86_400_000;
/** A projection from readings older than this is not shown. */
const STALE_AFTER_DAYS = 14;

// Whether lower values are better, judged from the metric's name. Strong
// words are checked first, so "readmission rate" is lower-better and
// "satisfaction rate" is higher-better. Unknown metrics return null.
const LOWER_STRONG = ['risk', 'wait', 'delay', 'defect', 'error', 'readmission', 'no-show', 'no show', 'cost', 'incident', 'injury', 'length of stay', 'backlog', 'scrap', 'rework', 'turnaround', 'overdue', 'left without', 'leave without', 'complaint', 'fall', 'infection', 'mortality', 'denial'];
const HIGHER = ['satisfaction', 'yield', 'utilization', 'throughput', 'compliance', 'adherence', 'revenue', 'productivity', 'on-time', 'on time', 'accuracy', 'uptime', 'availability', 'quality score', 'nps'];
const LOWER_WEAK = ['rate', 'time', 'minutes', 'hours', 'days'];

export function lowerIsBetter(name: string): boolean | null {
  const n = name.toLowerCase();
  if (LOWER_STRONG.some((k) => n.includes(k))) return true;
  if (HIGHER.some((k) => n.includes(k))) return false;
  if (LOWER_WEAK.some((k) => n.includes(k))) return true;
  return null;
}

function trendOverDays(points: Array<{ value: number; timestamp: string }>) {
  const t0 = new Date(points[0].timestamp).getTime();
  const x = points.map((p) => (new Date(p.timestamp).getTime() - t0) / DAY_MS);
  const y = points.map((p) => Number(p.value));
  const fit = olsRegression(y, [x], ['days']);
  if ('error' in fit) return null;
  const slope = fit.coefficients[1];
  return { slopePerDay: slope.coefficient, pValue: slope.pValue, rSquared: Math.max(0, fit.rSquared) };
}

function fmt(v: number) {
  return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
}

/** Strength of a repeating cycle: average correlation between successive cycles (0–1, signed). */
function seasonalStrength(data: number[], period: number): number {
  const cycles: number[][] = [];
  for (let i = 0; i + period <= data.length; i += period) cycles.push(data.slice(i, i + period));
  if (cycles.length < 2) return 0;
  let total = 0;
  let count = 0;
  for (let i = 0; i < cycles.length - 1; i++) {
    const a = cycles[i];
    const b = cycles[i + 1];
    const ma = a.reduce((s, v) => s + v, 0) / a.length;
    const mb = b.reduce((s, v) => s + v, 0) / b.length;
    let num = 0, da = 0, db = 0;
    for (let k = 0; k < period; k++) {
      num += (a[k] - ma) * (b[k] - mb);
      da += (a[k] - ma) ** 2;
      db += (b[k] - mb) ** 2;
    }
    if (da > 0 && db > 0) {
      total += num / Math.sqrt(da * db);
      count++;
    }
  }
  return count ? total / count : 0;
}

// Generate recommendations based on real data
export async function generateRecommendations(organizationId: string): Promise<Recommendation[]> {
  try {
    const recommendations: Recommendation[] = [];

    const { data: metrics } = await supabase
      .from('metrics')
      .select('id, name, unit, tags')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(20);

    for (const metric of metrics ?? []) {
      if ((metric.tags ?? []).includes('cpi-bridge')) continue;
      const { data: metricData } = await supabase
        .from('metric_data')
        .select('value')
        .eq('metric_id', metric.id)
        .eq('organization_id', organizationId)
        .order('timestamp', { ascending: false })
        .limit(30);
      if (!metricData || metricData.length < 10) continue;

      const values = metricData.map((d) => Number(d.value));
      if (values.some((v) => v < 0)) continue;
      const n = values.length;
      const avg = values.reduce((a, b) => a + b, 0) / n;
      if (avg <= 0) continue;
      // Small whole-number counts (e.g. 0-3 a day) swing a lot by nature;
      // a high percentage there is not a process problem.
      if (avg < 10 && values.every((v) => Number.isInteger(v))) continue;
      const sd = Math.sqrt(values.reduce((s, v) => s + (v - avg) ** 2, 0) / (n - 1));
      const cv = (sd / avg) * 100;
      if (cv <= 15) continue;

      const unit = metric.unit ? ` ${metric.unit}` : '';
      recommendations.push({
        id: `rec-${metric.id}`,
        title: `Reduce variation in ${metric.name}`,
        description: `Over the last ${n} readings, ${metric.name} swung by ${cv.toFixed(0)}% around its average of ${fmt(avg)}${unit} (typical swing ±${fmt(sd)}${unit}). Variation this large usually means the work is not being done the same way each time.`,
        priority: Math.min(100, Math.round(cv * 3)),
        effort: cv > 25 ? 'Medium' : 'Low',
        impact: `A steadier, more predictable ${metric.name}`,
        expectedBenefit: 'Aim to bring the swing below 15% of the average',
        timeframe: 'Check again after the next 30 readings',
        confidence: n >= 30 ? 90 : n >= 20 ? 80 : 70,
        basis: `${n} readings`,
        actions: [
          `Map how ${metric.name} is produced today and note where steps differ between shifts or people`,
          'Look at the highest and lowest readings and what was different on those days',
          'Agree one standard way of working with the people who do the work',
          'Track the swing on a control chart to see whether it narrows',
        ],
      });
    }

    // Failing data quality checks (last 7 days)
    const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
    const { data: qualityResults } = await supabase
      .from('data_quality_results')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('status', 'failed')
      .gte('checked_at', since)
      .limit(200);
    const failed = qualityResults?.length ?? 0;
    if (failed >= 3) {
      recommendations.push({
        id: 'rec-data-quality-fix',
        title: `Fix ${failed} failing data quality checks`,
        description: `${failed} data quality checks failed in the last 7 days. Analysis built on failing data can point the team in the wrong direction.`,
        priority: 85,
        effort: 'Medium',
        impact: 'Analysis and alerts you can rely on',
        expectedBenefit: 'All data quality checks passing',
        timeframe: 'Review this week',
        confidence: 95,
        basis: `${failed} failed checks in 7 days`,
        actions: [
          'Open Data Quality and group the failures by check',
          'Trace the most frequent failure back to its source system or step',
          'Fix the source, then re-run the checks',
        ],
      });
    }

    // Improvement projects close to their target date
    const { data: projects } = await supabase
      .from('dmaic_projects')
      .select('*')
      .eq('organization_id', organizationId)
      .in('status', ['active', 'in_progress']);
    for (const project of projects ?? []) {
      if (!project.target_completion_date) continue;
      const due = new Date(project.target_completion_date);
      const daysUntil = Math.ceil((due.getTime() - Date.now()) / DAY_MS);
      if (daysUntil <= 0 || daysUntil > 14) continue;
      recommendations.push({
        id: `rec-project-${project.id}`,
        title: `"${project.name}" is due in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`,
        description: `Target completion is ${due.toLocaleDateString()}. It is in the ${project.phase ?? 'current'} phase.${project.expected_savings ? ` The team recorded expected savings of $${Number(project.expected_savings).toLocaleString()} a year.` : ''}`,
        priority: daysUntil <= 7 ? 95 : 85,
        effort: 'Medium',
        impact: project.expected_savings ? `Recorded expected savings: $${Number(project.expected_savings).toLocaleString()}/year` : 'Keeps the project on its agreed date',
        expectedBenefit: `Finish by ${due.toLocaleDateString()}`,
        timeframe: `${daysUntil} day${daysUntil === 1 ? '' : 's'} left`,
        confidence: 95,
        basis: 'Project target date',
        actions: [
          'Review what is left in the current phase',
          'Clear blockers with the project sponsor',
          'If the date cannot be met, agree a new one and record why',
        ],
      });
    }

    return recommendations.sort((a, b) => b.priority - a.priority);
  } catch (error) {
    console.error('Error generating recommendations:', error);
    return [];
  }
}

// Predict when a metric's trend will cross its target
export async function generatePredictiveAlerts(organizationId: string): Promise<PredictiveAlert[]> {
  try {
    const alerts: PredictiveAlert[] = [];

    const { data: metrics } = await supabase
      .from('metrics')
      .select('id, name, unit, target_value, category, tags')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(20);

    for (const metric of metrics ?? []) {
      // A target of 0 is the placeholder older imports wrote; treat it as unset.
      const target = metric.target_value === null || metric.target_value === undefined || Number(metric.target_value) === 0 ? null : Number(metric.target_value);
      const lower = lowerIsBetter(metric.name);
      if (target === null || lower === null) continue;

      const { data: rows } = await supabase
        .from('metric_data')
        .select('value, timestamp')
        .eq('metric_id', metric.id)
        .eq('organization_id', organizationId)
        .order('timestamp', { ascending: false })
        .limit(30);
      if (!rows || rows.length < 10) continue;
      const points = [...rows].reverse();
      const lastAt = new Date(points[points.length - 1].timestamp);
      if (Date.now() - lastAt.getTime() > STALE_AFTER_DAYS * DAY_MS) continue;

      const trend = trendOverDays(points);
      if (!trend || trend.pValue >= 0.05 || trend.slopePerDay === 0) continue;

      const current = Number(points[points.length - 1].value);
      const onGoodSide = lower ? current <= target : current >= target;
      const worsening = lower ? trend.slopePerDay > 0 : trend.slopePerDay < 0;
      if (!worsening) continue;

      const unit = metric.unit ? ` ${metric.unit}` : '';
      const pace = `${trend.slopePerDay > 0 ? '+' : ''}${fmt(trend.slopePerDay)}${unit} a day`;
      const fitPct = Math.round(trend.rSquared * 100);
      let daysUntil = 0;
      let title: string;
      if (onGoodSide) {
        daysUntil = Math.ceil((target - current) / trend.slopePerDay);
        if (daysUntil <= 0 || daysUntil > 60) continue;
        title = `${metric.name} is on course to miss its target in about ${daysUntil} days`;
      } else {
        title = `${metric.name} is past its target and still getting worse`;
      }
      const predicted = new Date(lastAt.getTime() + daysUntil * DAY_MS);

      alerts.push({
        id: `alert-${metric.id}`,
        type: !onGoodSide || daysUntil <= 7 ? 'critical' : daysUntil <= 21 ? 'warning' : 'info',
        title,
        description: `Now ${fmt(current)}${unit}, target ${fmt(target)}${unit} (${lower ? 'lower' : 'higher'} is better). Over the last ${points.length} readings it has moved ${pace}; a straight line explains ${fitPct}% of that movement (p ${trend.pValue < 0.001 ? '< 0.001' : '= ' + trend.pValue.toFixed(3)}).${onGoodSide ? ` If the trend holds, it crosses the target around ${predicted.toLocaleDateString()}.` : ''}`,
        predictedDate: predicted.toLocaleDateString(),
        daysUntil,
        confidence: fitPct,
        basis: `${points.length} readings, trend fit ${fitPct}%`,
        category: metric.category || 'Performance',
        metricId: metric.id,
        actions: [
          `Find when the trend in ${metric.name} started and what changed around then`,
          'Compare it with related metrics on the Analyze page',
          onGoodSide ? 'Agree a response with the process owner before the projected date' : 'Agree a response with the process owner now',
        ],
      });
    }

    const sortedAlerts = alerts.sort((a, b) => {
      const typePriority = { critical: 0, warning: 1, info: 2 };
      const typeDiff = typePriority[a.type] - typePriority[b.type];
      if (typeDiff !== 0) return typeDiff;
      return a.daysUntil - b.daysUntil;
    });

    await Promise.allSettled(
      sortedAlerts.map((alert) =>
        persistAIEvaluationEvent(
          buildPredictiveAlertEvaluationEvent({
            alert,
            organizationId,
          })
        )
      )
    );

    return sortedAlerts;
  } catch (error) {
    console.error('Error generating predictive alerts:', error);
    return [];
  }
}

// Detect patterns in data
export async function detectPatterns(metricId: string, limit = 90): Promise<Pattern[]> {
  try {
    const patterns: Pattern[] = [];

    const { data: metricData } = await supabase
      .from('metric_data')
      .select('value, timestamp')
      .eq('metric_id', metricId)
      .order('timestamp', { ascending: false })
      .limit(limit);

    if (!metricData || metricData.length < 14) return patterns;
    const points = [...metricData].reverse();
    const values = points.map((d) => Number(d.value));

    const trend = trendOverDays(points);
    if (trend && trend.pValue < 0.05) {
      const fitPct = Math.round(trend.rSquared * 100);
      patterns.push({
        type: 'trend',
        description: `${trend.slopePerDay > 0 ? 'Rising' : 'Falling'} by about ${fmt(Math.abs(trend.slopePerDay))} a day over ${values.length} readings`,
        confidence: fitPct,
        basis: `trend fit ${fitPct}%, p ${trend.pValue < 0.001 ? '< 0.001' : '= ' + trend.pValue.toFixed(3)}`,
        data: values,
      });
    }

    for (const [period, label] of [[7, 'Weekly'], [30, 'Monthly']] as const) {
      if (values.length < period * 2) continue;
      const strength = seasonalStrength(values, period);
      if (strength > 0.5) {
        patterns.push({
          type: 'seasonal',
          description: `${label} cycle: each ${period}-reading stretch looks like the one before`,
          confidence: Math.round(strength * 100),
          basis: `cycle-to-cycle correlation ${strength.toFixed(2)}`,
          period,
          data: values,
        });
      }
    }

    return patterns;
  } catch (error) {
    console.error('Error detecting patterns:', error);
    return [];
  }
}

// Forecast future values
export async function forecastMetric(metricId: string, daysAhead: number): Promise<number[]> {
  try {
    const { data: metricData } = await supabase
      .from('metric_data')
      .select('value')
      .eq('metric_id', metricId)
      .order('timestamp', { ascending: true })
      .limit(90);

    if (!metricData || metricData.length < 14) {
      return [];
    }

    const values = metricData.map(d => d.value);
    const { slope, intercept } = linearRegression(values);

    // Generate forecast
    const forecast: number[] = [];
    const startIndex = values.length;

    for (let i = 0; i < daysAhead; i++) {
      const predictedValue = slope * (startIndex + i) + intercept;
      forecast.push(Math.max(0, predictedValue));
    }

    return forecast;
  } catch (error) {
    console.error('Error forecasting metric:', error);
    return [];
  }
}
