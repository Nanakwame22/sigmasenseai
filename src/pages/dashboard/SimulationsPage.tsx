import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../hooks/useToast';
import { supabase } from '../../lib/supabase';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import InsightSummary from '../../components/common/InsightSummary';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { buildForecast, isMeasuredAccuracy } from '../../services/forecasting';

interface ForecastPoint {
  date: string;
  predicted_value: number;
  confidence_lower: number;
  confidence_upper: number;
}

interface Forecast {
  id: string;
  metric_id: string;
  metric_name?: string;
  name?: string;
  model_type?: string;
  forecast_horizon?: number;
  forecast_data: ForecastPoint[];
  accuracy_metrics?: unknown;
  created_at: string;
}

interface Anomaly {
  id: string;
  metric_id: string;
  metric_name?: string;
  detected_at: string;
  value: number;
  expected_value: number;
  deviation: number;
  severity: string;
  anomaly_type: string;
}

interface Metric {
  id: string;
  name: string;
  current_value: number;
}

export default function SimulationsPage() {
  const { organization, user } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [retrainingModels, setRetrainingModels] = useState(false);
  const [showRetrainConfirm, setShowRetrainConfirm] = useState(false);
  const [forecastData, setForecastData] = useState<Forecast[]>([]);
  const [anomalies, setAnomalies] = useState<Anomaly[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [hasData, setHasData] = useState(false);

  useEffect(() => {
    if (organization?.id) {
      loadAllData();
    }
  }, [organization?.id]);

  const loadAllData = async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadForecasts(),
        loadAnomalies(),
        loadMetrics()
      ]);
    } catch (error) {
      console.error('Error loading data:', error);
      showToast('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadForecasts = async () => {
    if (!organization?.id) return;

    const { data, error } = await supabase
      .from('forecasts')
      .select(`
        id,
        metric_id,
        name,
        model_type,
        forecast_horizon,
        forecast_data,
        accuracy_metrics,
        created_at,
        metrics (name)
      `)
      .eq('organization_id', organization.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) {
      console.error('Error loading forecasts:', error);
      return;
    }

    const formattedData = (data || []).map((f: any) => ({
      id: f.id,
      metric_id: f.metric_id,
      metric_name: f.metrics?.name || f.name || 'Unknown Metric',
      name: f.name,
      model_type: f.model_type,
      forecast_horizon: f.forecast_horizon,
      forecast_data: Array.isArray(f.forecast_data) ? f.forecast_data : [],
      accuracy_metrics: f.accuracy_metrics,
      created_at: f.created_at,
    }));

    setForecastData(formattedData);
    if (formattedData.length > 0) setHasData(true);
  };

  const loadAnomalies = async () => {
    if (!organization?.id) return;

    const { data, error } = await supabase
      .from('anomalies')
      .select(`
        id,
        metric_id,
        detected_at,
        value,
        expected_value,
        deviation,
        severity,
        anomaly_type,
        metrics (name)
      `)
      .eq('organization_id', organization.id)
      .gte('detected_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
      .order('detected_at', { ascending: false })
      .limit(10);

    if (error) {
      console.error('Error loading anomalies:', error);
      return;
    }

    const formattedData = (data || []).map((a: any) => ({
      id: a.id,
      metric_id: a.metric_id,
      metric_name: a.metrics?.name || 'Unknown Metric',
      detected_at: a.detected_at,
      value: a.value,
      expected_value: a.expected_value,
      deviation: a.deviation,
      severity: a.severity,
      anomaly_type: a.anomaly_type
    }));

    setAnomalies(formattedData);
    if (formattedData.length > 0) setHasData(true);
  };

  const loadMetrics = async () => {
    if (!organization?.id) return;

    const { data, error } = await supabase
      .from('metrics')
      .select('id, name, current_value')
      .eq('organization_id', organization.id)
      .order('name', { ascending: true });

    if (error) {
      console.error('Error loading metrics:', error);
      return;
    }

    setMetrics(data || []);
    if ((data || []).length > 0) setHasData(true);
  };

  const handleRetrainModels = async () => {
    setShowRetrainConfirm(true);
  };

  const confirmRetrain = async () => {
    setShowRetrainConfirm(false);
    setRetrainingModels(true);

    try {
      if (!organization?.id || !user?.id) {
        throw new Error('Organization or user not found');
      }

      const { data: metricsData, error: metricsError } = await supabase
        .from('metrics')
        .select('id, name')
        .eq('organization_id', organization.id);

      if (metricsError) throw metricsError;

      if (!metricsData || metricsData.length === 0) {
        showToast('No metrics found to train models on', 'error');
        setRetrainingModels(false);
        return;
      }

      let forecastsCreated = 0;

      for (const metric of metricsData) {
        const { data: metricData, error: dataError } = await supabase
          .from('metric_data')
          .select('value, timestamp')
          .eq('metric_id', metric.id)
          .eq('organization_id', organization.id)
          .order('timestamp', { ascending: true });

        if (dataError || !metricData || metricData.length < 3) continue;

        const result = buildForecast(
          metricData.map((d: any) => ({ timestamp: d.timestamp, value: Number(d.value) })),
          'linear',
          30,
          0.95,
        );
        const forecastPoints: ForecastPoint[] = result.forecast.map((p) => ({
          date: p.date,
          predicted_value: p.value,
          confidence_lower: p.lower,
          confidence_upper: p.upper,
        }));

        // Delete old forecasts for this metric
        await supabase
          .from('forecasts')
          .delete()
          .eq('metric_id', metric.id)
          .eq('organization_id', organization.id);

        const { error: insertError } = await supabase
          .from('forecasts')
          .insert({
            organization_id: organization.id,
            metric_id: metric.id,
            name: `${metric.name}: next 30 readings`,
            model_type: 'linear_regression',
            forecast_horizon: 30,
            confidence_level: 0.95,
            historical_data: result.historical,
            forecast_data: forecastPoints,
            // Holdout-tested figures, or none when there is too little history to test.
            accuracy_metrics: result.accuracy,
            status: 'completed',
            created_by: user.id,
          });

        if (!insertError) forecastsCreated++;
      }

      if (forecastsCreated > 0) {
        showToast(`Successfully generated forecasts for ${forecastsCreated} metrics`, 'success');
        await loadAllData();
      } else {
        showToast('No forecasts could be generated. Ensure metrics have at least 3 data points.', 'error');
      }
    } catch (error) {
      console.error('Error retraining models:', error);
      showToast('Failed to retrain models', 'error');
    } finally {
      setRetrainingModels(false);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical': return 'text-red-600 bg-red-50';
      case 'high': return 'text-orange-600 bg-orange-50';
      case 'medium': return 'text-yellow-600 bg-yellow-50';
      default: return 'text-blue-600 bg-blue-50';
    }
  };

  const getSeverityWeight = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical': return 1;
      case 'high': return 0.75;
      case 'medium': return 0.5;
      default: return 0.25;
    }
  };

  // Only forecasts tested on held-back readings count. Older forecasts stored
  // made-up figures and are reported as untested until regenerated.
  const calculateModelAccuracy = () => {
    if (forecastData.length === 0) return null;
    const measured = forecastData.map((f) => f.accuracy_metrics).filter(isMeasuredAccuracy);
    const withMape = measured.filter((m) => m.mape !== null);
    const avg = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / Math.max(list.length, 1);
    return {
      measuredCount: measured.length,
      total: forecastData.length,
      mae: measured.length ? avg(measured.map((m) => Number(m.mae))) : null,
      rmse: measured.length ? avg(measured.map((m) => Number(m.rmse))) : null,
      mape: withMape.length ? avg(withMape.map((m) => Number(m.mape))) : null,
      accuracy: withMape.length ? Math.max(0, 100 - avg(withMape.map((m) => Number(m.mape)))) : null,
    };
  };

  // Flatten all forecast points across all forecasts for the chart
  const allForecastPoints: (ForecastPoint & { metric_name: string })[] = forecastData.flatMap(f =>
    (f.forecast_data || [])
      .filter(p => p && p.predicted_value != null)
      .map(p => ({ ...p, metric_name: f.metric_name || '' }))
  ).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(0, 30);

  const modelAccuracy = calculateModelAccuracy();

  const trendDrivers = metrics
    .map((metric) => {
      const metricForecast = forecastData.find((forecast) => forecast.metric_id === metric.id);
      const points = metricForecast?.forecast_data || [];
      const firstPoint = points[0]?.predicted_value ?? metric.current_value ?? 0;
      const lastPoint = points[points.length - 1]?.predicted_value ?? firstPoint;
      const forecastChangePct = firstPoint !== 0 ? ((lastPoint - firstPoint) / Math.abs(firstPoint)) * 100 : 0;
      const metricAnomalies = anomalies.filter((anomaly) => anomaly.metric_id === metric.id);
      const anomalyPressure = metricAnomalies.reduce(
        (sum, anomaly) => sum + Math.abs(anomaly.deviation || 0) * getSeverityWeight(anomaly.severity),
        0
      );
      const score = Math.abs(forecastChangePct) * 0.65 + anomalyPressure * 0.35;

      return {
        metricId: metric.id,
        metricName: metric.name,
        forecastChangePct,
        anomalyCount: metricAnomalies.length,
        anomalyPressure,
        score,
      };
    })
    .filter((driver) => driver.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const maxTrendDriverScore = Math.max(...trendDrivers.map((driver) => driver.score), 0);
  const topDriver = trendDrivers[0];
  const criticalAnomalies = anomalies.filter((anomaly) => anomaly.severity?.toLowerCase() === 'critical').length;
  const summaryTitle = forecastData.length > 0 ? 'What This Means In Plain English' : 'Simulation Readiness Summary';
  const summaryText = forecastData.length > 0
    ? `The platform has active forecasts for ${forecastData.length} metric${forecastData.length === 1 ? '' : 's'} and is tracking ${anomalies.length} recent anomaly${anomalies.length === 1 ? '' : 'ies'}. ${modelAccuracy?.accuracy != null ? `Tested on readings they had not seen, the forecasts are off by ${modelAccuracy.mape!.toFixed(1)}% on average.` : 'Forecast accuracy has not been measured yet; regenerate the forecasts to test them against recent readings.'}`
    : `This page is ready to support predictive simulations, but it needs more trained forecasts before it can show strong forward-looking guidance.`;
  const summaryDriver = topDriver
    ? `${topDriver.metricName} is the strongest current driver, showing a projected ${topDriver.forecastChangePct >= 0 ? 'increase' : 'decrease'} of ${Math.abs(topDriver.forecastChangePct).toFixed(1)}% and ${topDriver.anomalyCount} recent anomaly${topDriver.anomalyCount === 1 ? '' : 'ies'}.`
    : 'No single metric is standing out yet as a dominant driver, which usually means the predictive layer needs more history or more trained forecasts.';
  const summaryGuidance = criticalAnomalies > 0
    ? `There ${criticalAnomalies === 1 ? 'is' : 'are'} ${criticalAnomalies} critical anomal${criticalAnomalies === 1 ? 'y' : 'ies'} in the recent window, so treat the forecast as an early warning system and review those signals first.`
    : 'Use the driver ranking below to decide which metric needs attention first, then retrain models after new data arrives so the outlook stays current.';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!hasData) {
    return (
      <div className="p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Predictive Insights</h1>
            <p className="text-gray-600 mt-1">AI-powered forecasting and anomaly detection</p>
          </div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <i className="ri-line-chart-line text-3xl text-indigo-600"></i>
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">No Predictive Data Yet</h2>
          <p className="text-gray-600 mb-6 max-w-2xl mx-auto">
            To generate forecasts and detect anomalies, you need metrics with historical data.
            Start by creating metrics and adding data points, then return here to train predictive models.
          </p>
          <div className="flex items-center justify-center gap-4">
            <a
              href="/dashboard/metrics"
              className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
            >
              <i className="ri-add-line"></i>
              Create Metrics
            </a>
            <button
              onClick={handleRetrainModels}
              disabled={retrainingModels}
              className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-2"
            >
              <i className="ri-refresh-line"></i>
              Try Training Models
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Predictive Insights</h1>
          <p className="text-gray-600 mt-1">AI-powered forecasting and anomaly detection</p>
        </div>
        <button
          onClick={handleRetrainModels}
          disabled={retrainingModels}
          className="px-4 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 whitespace-nowrap bg-cyan-700 hover:bg-cyan-800 text-white"
        >
          {retrainingModels ? (
            <>
              <i className="ri-loader-4-line animate-spin"></i>
              Retraining...
            </>
          ) : (
            <>
              <i className="ri-refresh-line"></i>
              Retrain Models
            </>
          )}
        </button>
      </div>

      <InsightSummary
        title={summaryTitle}
        summary={summaryText}
        driver={summaryDriver}
        guidance={summaryGuidance}
      />

      {/* Model Accuracy Overview */}
      {modelAccuracy && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-gray-600">Forecast Accuracy</h3>
                <i className="ri-check-line text-green-600"></i>
              </div>
              <p className="text-3xl font-bold text-gray-900">{modelAccuracy.accuracy != null ? `${modelAccuracy.accuracy.toFixed(1)}%` : '—'}</p>
              <p className="text-xs text-gray-500 mt-1">100 − average % error on held-back readings</p>
            </div>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-gray-600">MAE</h3>
                <i className="ri-bar-chart-line text-indigo-600"></i>
              </div>
              <p className="text-3xl font-bold text-gray-900">{modelAccuracy.mae != null ? modelAccuracy.mae.toFixed(2) : '—'}</p>
              <p className="text-xs text-gray-500 mt-1">Average miss, in the metric's units</p>
            </div>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-gray-600">RMSE</h3>
                <i className="ri-line-chart-line text-indigo-600"></i>
              </div>
              <p className="text-3xl font-bold text-gray-900">{modelAccuracy.rmse != null ? modelAccuracy.rmse.toFixed(2) : '—'}</p>
              <p className="text-xs text-gray-500 mt-1">Like MAE, but big misses count more</p>
            </div>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-gray-600">Tested Forecasts</h3>
                <i className="ri-calendar-line text-indigo-600"></i>
              </div>
              <p className="text-3xl font-bold text-gray-900">{modelAccuracy.measuredCount} of {modelAccuracy.total}</p>
              <p className="text-xs text-gray-500 mt-1">Checked against held-back readings</p>
            </div>
          </div>
          {modelAccuracy.measuredCount < modelAccuracy.total && (
            <p className="text-xs text-amber-700">
              {modelAccuracy.total - modelAccuracy.measuredCount} forecast{modelAccuracy.total - modelAccuracy.measuredCount === 1 ? ' was' : 's were'} made before accuracy was tested, or {modelAccuracy.total - modelAccuracy.measuredCount === 1 ? 'has' : 'have'} under 10 readings. Regenerate to test {modelAccuracy.total - modelAccuracy.measuredCount === 1 ? 'it' : 'them'}.
            </p>
          )}
        </div>
      )}

      {/* Forecast Chart */}
      {allForecastPoints.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">30-Day Forecast</h2>
          <div className="h-64 flex items-end justify-between gap-1">
            {allForecastPoints.map((point, index) => {
              const predictedValue = point.predicted_value ?? 0;
              const confidenceUpper = point.confidence_upper ?? predictedValue;
              const confidenceLower = point.confidence_lower ?? 0;
              const maxValue = Math.max(...allForecastPoints.map(f => (f.confidence_upper ?? f.predicted_value ?? 0)));
              const height = maxValue > 0 ? (predictedValue / maxValue) * 100 : 0;
              return (
                <div key={index} className="flex-1 flex flex-col items-center group relative">
                  <div
                    className="w-full bg-indigo-100 rounded-t relative cursor-pointer hover:bg-indigo-200 transition-colors"
                    style={{ height: `${Math.max(2, height)}%` }}
                  >
                    <div className="absolute inset-0 bg-indigo-500 opacity-50 rounded-t"></div>
                  </div>
                  {index % 5 === 0 && (
                    <span className="text-xs text-gray-500 mt-1">
                      {new Date(point.date).getDate()}
                    </span>
                  )}
                  <div className="absolute bottom-full mb-2 hidden group-hover:block bg-gray-900 text-white text-xs rounded px-2 py-1 whitespace-nowrap z-10">
                    <div>{new Date(point.date).toLocaleDateString()}</div>
                    <div>Value: {predictedValue.toFixed(1)}</div>
                    <div className="text-gray-300">
                      Range: {confidenceLower.toFixed(1)} – {confidenceUpper.toFixed(1)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-center justify-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-indigo-500 rounded"></div>
              <span className="text-gray-600">Predicted Value</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-indigo-100 rounded"></div>
              <span className="text-gray-600">Confidence Interval</span>
            </div>
          </div>
        </div>
      )}

      {/* Predicted Anomalies */}
      {anomalies.length > 0 ? (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Predicted Anomalies</h2>
          <div className="space-y-4">
            {anomalies.map((anomaly) => (
              <div key={anomaly.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${getSeverityColor(anomaly.severity)}`}>
                        {anomaly.severity?.toUpperCase() || 'UNKNOWN'}
                      </span>
                      <span className="text-sm text-gray-600">
                        {new Date(anomaly.detected_at).toLocaleDateString()}
                      </span>
                      <span className="text-xs text-gray-500 px-2 py-1 bg-gray-100 rounded">
                        {anomaly.anomaly_type || 'anomaly'}
                      </span>
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-1">{anomaly.metric_name}</h3>
                    <div className="grid grid-cols-3 gap-4 text-sm mt-3">
                      <div>
                        <span className="text-gray-600">Expected:</span>
                        <span className="ml-2 font-medium text-gray-900">{anomaly.expected_value.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-gray-600">Actual:</span>
                        <span className="ml-2 font-medium text-gray-900">{anomaly.value.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-gray-600">Deviation:</span>
                        <span className="ml-2 font-medium text-red-600">{Math.abs(anomaly.deviation).toFixed(1)}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Predicted Anomalies</h2>
          <div className="text-center py-8">
            <i className="ri-checkbox-circle-line text-4xl text-green-600 mb-2"></i>
            <p className="text-gray-600">No anomalies detected in the forecast period</p>
          </div>
        </div>
      )}

      {/* Trend Analysis */}
      {metrics.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">Trend Analysis — Key Drivers</h2>
          <div className="space-y-3">
            {trendDrivers.length > 0 ? (
              trendDrivers.map((driver) => {
                const impact = maxTrendDriverScore > 0 ? Math.max(8, (driver.score / maxTrendDriverScore) * 100) : 0;
                return (
                <div key={driver.metricId}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-700">{driver.metricName}</span>
                    <span className="font-medium text-gray-900">{impact.toFixed(0)}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-indigo-600 h-2 rounded-full transition-all"
                      style={{ width: `${impact}%` }}
                    ></div>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500 mt-1">
                    <span>
                      Forecast movement: {driver.forecastChangePct >= 0 ? '+' : ''}{driver.forecastChangePct.toFixed(1)}%
                    </span>
                    <span>
                      {driver.anomalyCount} anomaly{driver.anomalyCount === 1 ? '' : 'ies'}
                    </span>
                  </div>
                </div>
              );
              })
            ) : (
              <div className="text-sm text-gray-500">
                Trend drivers will appear here once forecasts and anomalies are available for your metrics.
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={showRetrainConfirm}
        title="Retrain AI Models"
        message="This will generate new forecasts for all metrics with sufficient historical data (at least 3 data points). Existing forecasts will be replaced. This process may take a few moments. Proceed?"
        confirmLabel="Retrain Models"
        cancelLabel="Cancel"
        onConfirm={confirmRetrain}
        onCancel={() => setShowRetrainConfirm(false)}
        variant="warning"
      />
    </div>
  );
}
