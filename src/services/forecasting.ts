// Forecasting used by the Simulations and Advanced Forecasting pages.
//
// Three simple, explainable models, each scored honestly: accuracy comes from
// a holdout test (fit on the older readings, predict the newest ones the model
// has not seen), and prediction ranges come from the model's own errors.

export type ForecastModelKey = 'linear' | 'seasonal' | 'smoothing';

export interface SeriesPoint {
  timestamp: string;
  value: number;
}

export interface ForecastPointOut {
  date: string;
  value: number;
  lower: number;
  upper: number;
}

export interface ForecastAccuracy {
  /** How the figures were measured. Older forecasts without this were never tested. */
  method: 'holdout';
  train_points: number;
  holdout_points: number;
  mae: string;
  rmse: string;
  /** Mean absolute percentage error; null when actual values include zero. */
  mape: string | null;
  /** Out-of-sample R²: 1 means perfect, 0 means no better than the holdout average, below 0 means worse. */
  r_squared: string;
}

export interface ForecastResult {
  historical: Array<{ date: string; value: number }>;
  forecast: ForecastPointOut[];
  accuracy: ForecastAccuracy | null;
  /** Typical spacing between readings, in days. */
  stepDays: number;
  /** Standard deviation of the model's in-sample errors. */
  residualSd: number;
}

/** Map the model names stored in the database to the three models here. */
export function toModelKey(stored: string | null | undefined): ForecastModelKey {
  if (stored === 'prophet' || stored === 'seasonal') return 'seasonal';
  if (stored === 'exponential' || stored === 'smoothing') return 'smoothing';
  return 'linear';
}

export const MODEL_LABELS: Record<ForecastModelKey, string> = {
  linear: 'Linear Trend',
  seasonal: 'Trend + Weekday Pattern',
  smoothing: "Holt's Exponential Smoothing",
};

const ALPHA = 0.35;
const BETA = 0.15;
const MIN_HOLDOUT_HISTORY = 10;

const mean = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);

function zFor(confidence: number) {
  const c = confidence > 1 ? confidence / 100 : confidence;
  if (c >= 0.99) return 2.576;
  if (c >= 0.95) return 1.96;
  if (c >= 0.9) return 1.645;
  if (c >= 0.8) return 1.282;
  return 1.0;
}

interface Fitted {
  /** Prediction for the observation h steps after the last training point, falling on `at`. */
  predict: (h: number, at: Date) => number;
  /** In-sample errors (actual − fitted). */
  residuals: number[];
  /** Number of fitted parameters, for the error degrees of freedom. */
  params: number;
}

function fitLinear(values: number[]): Fitted {
  const n = values.length;
  const xMean = (n - 1) / 2;
  const yMean = mean(values);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (i - xMean) * (values[i] - yMean);
    sxx += (i - xMean) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = yMean - slope * xMean;
  return {
    predict: (h) => intercept + slope * (n - 1 + h),
    residuals: values.map((v, i) => v - (intercept + slope * i)),
    params: 2,
  };
}

function fitSeasonal(values: number[], dates: Date[]): Fitted {
  const base = fitLinear(values);
  // Average trend error by weekday becomes that weekday's adjustment.
  const byDay: number[][] = Array.from({ length: 7 }, () => []);
  base.residuals.forEach((e, i) => byDay[dates[i].getUTCDay()].push(e));
  const adj = byDay.map((list) => (list.length ? mean(list) : 0));
  const used = adj.filter((_, d) => byDay[d].length > 0).length;
  return {
    predict: (h, at) => base.predict(h, at) + adj[at.getUTCDay()],
    residuals: base.residuals.map((e, i) => e - adj[dates[i].getUTCDay()]),
    params: 2 + Math.max(used - 1, 0),
  };
}

function fitSmoothing(values: number[]): Fitted {
  // Holt's linear method: a smoothed level plus a smoothed trend.
  let level = values[0];
  let trend = values.length > 1 ? values[1] - values[0] : 0;
  const residuals: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const oneStep = level + trend;
    residuals.push(values[i] - oneStep);
    const prevLevel = level;
    level = ALPHA * values[i] + (1 - ALPHA) * (level + trend);
    trend = BETA * (level - prevLevel) + (1 - BETA) * trend;
  }
  return {
    predict: (h) => level + h * trend,
    residuals,
    params: 2,
  };
}

function fit(model: ForecastModelKey, values: number[], dates: Date[]): Fitted {
  if (model === 'seasonal') return fitSeasonal(values, dates);
  if (model === 'smoothing') return fitSmoothing(values);
  return fitLinear(values);
}

function intervalScale(model: ForecastModelKey, h: number, n: number) {
  if (model === 'smoothing') return Math.sqrt(1 + (h - 1) * ALPHA * ALPHA * (1 + h * BETA) ** 2);
  return Math.sqrt(1 + 1 / n + h / n);
}

function medianStepMs(dates: Date[]) {
  const gaps: number[] = [];
  for (let i = 1; i < dates.length; i++) {
    const g = dates[i].getTime() - dates[i - 1].getTime();
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return 86_400_000;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function backtest(model: ForecastModelKey, values: number[], dates: Date[]): ForecastAccuracy | null {
  const n = values.length;
  if (n < MIN_HOLDOUT_HISTORY) return null;
  const k = Math.max(3, Math.floor(n * 0.2));
  const trainV = values.slice(0, n - k);
  const trainD = dates.slice(0, n - k);
  const f = fit(model, trainV, trainD);
  const actual = values.slice(n - k);
  const predicted = actual.map((_, i) => f.predict(i + 1, dates[n - k + i]));
  const errors = actual.map((a, i) => a - predicted[i]);
  const mae = mean(errors.map(Math.abs));
  const rmse = Math.sqrt(mean(errors.map((e) => e * e)));
  const hasZero = actual.some((a) => a === 0);
  const mape = hasZero ? null : mean(actual.map((a, i) => Math.abs(errors[i] / a))) * 100;
  const aMean = mean(actual);
  const sst = actual.reduce((s, a) => s + (a - aMean) ** 2, 0);
  const sse = errors.reduce((s, e) => s + e * e, 0);
  const r2 = sst === 0 ? (sse === 0 ? 1 : 0) : 1 - sse / sst;
  return {
    method: 'holdout',
    train_points: n - k,
    holdout_points: k,
    mae: mae.toFixed(2),
    rmse: rmse.toFixed(2),
    mape: mape === null ? null : mape.toFixed(2),
    r_squared: r2.toFixed(3),
  };
}

/**
 * Forecast `horizon` future readings of a series. Readings are assumed to keep
 * their usual spacing (the median gap between past readings).
 */
export function buildForecast(
  points: SeriesPoint[],
  model: ForecastModelKey,
  horizon: number,
  confidence: number,
): ForecastResult {
  const sorted = [...points]
    .filter((p) => Number.isFinite(Number(p.value)))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  if (sorted.length < 3) throw new Error(`Need at least 3 readings to forecast; found ${sorted.length}.`);

  const values = sorted.map((p) => Number(p.value));
  const dates = sorted.map((p) => new Date(p.timestamp));
  const n = values.length;
  const f = fit(model, values, dates);
  const dof = Math.max(f.residuals.length - f.params, 1);
  const residualSd = Math.sqrt(f.residuals.reduce((s, e) => s + e * e, 0) / dof);
  const z = zFor(confidence);
  const step = medianStepMs(dates);
  const last = dates[n - 1].getTime();
  const nonNegative = values.every((v) => v >= 0);
  const clamp = (v: number) => (nonNegative ? Math.max(0, v) : v);

  const forecast: ForecastPointOut[] = [];
  for (let h = 1; h <= horizon; h++) {
    const at = new Date(last + h * step);
    const value = f.predict(h, at);
    const spread = z * residualSd * intervalScale(model, h, n);
    forecast.push({
      date: at.toISOString(),
      value: clamp(value),
      lower: clamp(value - spread),
      upper: clamp(value + spread),
    });
  }

  return {
    historical: sorted.map((p) => ({ date: new Date(p.timestamp).toISOString(), value: Number(p.value) })),
    forecast,
    accuracy: backtest(model, values, dates),
    stepDays: step / 86_400_000,
    residualSd,
  };
}

/** True when stored accuracy figures came from a real holdout test. */
export function isMeasuredAccuracy(metrics: unknown): metrics is ForecastAccuracy {
  return !!metrics && typeof metrics === 'object' && (metrics as { method?: string }).method === 'holdout';
}
