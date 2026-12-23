import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useDashboardData } from '../../hooks/useDashboardData';
import MetricTrendChart from './components/MetricTrendChart';
import KPIHealthGrid from './components/KPIHealthGrid';
import OperationalTrustPanel from '../../components/common/OperationalTrustPanel';
import GettingStartedChecklist from './components/GettingStartedChecklist';
import DataFreshnessNotice from './components/DataFreshnessNotice';
import { useDataFreshness, shortDate, timeAgo } from '../../hooks/useDataFreshness';

const cardVariants = {
  hidden: { opacity: 0, y: 18 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.38, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] },
  }),
};

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: string;
  iconBg: string;
  trend?: { value: string; up: boolean } | null;
  accent: string;
}

function StatCard({ title, value, subtitle, icon, iconBg, trend, accent }: StatCardProps) {
  return (
    <div className="bg-white rounded-xl border border-border/60 shadow-elevation-2 hover:shadow-elevation-4 hover:-translate-y-0.5 transition-all duration-200 relative overflow-hidden group">
      {/* Gradient top border */}
      <div className={`absolute top-0 left-0 right-0 h-0.5 ${accent} opacity-80`}></div>
      {/* Subtle inner glow on hover */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-slate-50/60 pointer-events-none rounded-xl"></div>
      <div className="p-5 relative">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-brand-400 uppercase tracking-widest truncate">{title}</p>
            <p className="text-kpi-medium text-brand-900 mt-1.5 tabular-nums leading-none font-bold">{value}</p>
            <p className="text-xs text-brand-400 mt-1.5 leading-snug">{subtitle}</p>
          </div>
          <div className={`w-11 h-11 ${iconBg} rounded-xl flex items-center justify-center transition-all duration-200 flex-shrink-0`}>
            <i className={`${icon} text-white text-lg`}></i>
          </div>
        </div>
        {trend && (
          <div className={`mt-3 flex items-center gap-1.5 text-xs font-bold ${trend.up ? 'text-emerald-600' : 'text-red-500'}`}>
            <div className={`w-4 h-4 rounded-full flex items-center justify-center ${trend.up ? 'bg-emerald-100' : 'bg-red-100'}`}>
              <i className={`${trend.up ? 'ri-arrow-up-line' : 'ri-arrow-down-line'} text-[10px]`}></i>
            </div>
            <span>{trend.value}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function formatLastUpdated(date: Date) {
  const diffSecs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSecs < 60) return `${diffSecs}s ago`;
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export default function DashboardHome() {
  const navigate = useNavigate();
  const { stats, loading, error, isRealtimeConnected, lastUpdated } = useDashboardData();
  const { freshness } = useDataFreshness();
  // "Live" only when the connection is up AND at least one metric is current.
  const allStale = !!freshness && freshness.metrics_with_data > 0 && freshness.stale_count === freshness.metrics_with_data;

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-6 w-56 bg-brand-100 rounded-lg"></div>
            <div className="h-3.5 w-72 bg-brand-100 rounded-lg"></div>
          </div>
          <div className="h-10 w-32 bg-brand-100 rounded-premium"></div>
        </div>
        {/* Trust panel */}
        <div className="h-14 bg-brand-50 border border-border rounded-premium-lg"></div>
        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-white rounded-premium border border-border shadow-elevation-1 p-5 h-28">
              <div className="flex items-start justify-between">
                <div className="space-y-2 flex-1">
                  <div className="h-2.5 w-20 bg-brand-100 rounded"></div>
                  <div className="h-8 w-14 bg-brand-100 rounded"></div>
                  <div className="h-2.5 w-28 bg-brand-100 rounded"></div>
                </div>
                <div className="w-10 h-10 bg-brand-100 rounded-premium flex-shrink-0"></div>
              </div>
            </div>
          ))}
        </div>
        {/* Trend + AI panel */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 h-[340px]">
            <div className="h-4 w-40 bg-brand-100 rounded mb-6"></div>
            <div className="h-[260px] bg-brand-50 rounded-xl"></div>
          </div>
          <div className="bg-brand-900 rounded-premium-lg shadow-elevation-4 p-5 h-[340px]">
            <div className="h-4 w-28 bg-brand-800 rounded mb-4"></div>
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-16 bg-brand-800/60 rounded-xl"></div>
              ))}
            </div>
          </div>
        </div>
        {/* KPI grid placeholder */}
        <div className="h-48 bg-white rounded-premium-lg border border-border shadow-elevation-1"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-[80vh]">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="w-14 h-14 bg-red-50 rounded-premium-lg flex items-center justify-center border border-red-100">
            <i className="ri-error-warning-line text-red-500 text-2xl"></i>
          </div>
          <div>
            <p className="text-red-600 font-semibold">Failed to load dashboard</p>
            <p className="text-brand-400 text-sm mt-1">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  // Only metrics with a real target and a clear better direction are scored.
  const scoredCount = stats.kpiHealthGrid.filter((item) => item.healthPct !== null).length;
  const healthLabel = scoredCount > 0 ? `${stats.avgMetricValue.toFixed(0)}%` : '—';

  const dedupedRecentAlerts = stats.recentAlerts.reduce<Array<(typeof stats.recentAlerts[number]) & { repeatCount: number }>>((acc, alert) => {
    const key = `${alert.title.trim().toLowerCase()}::${alert.severity.toLowerCase()}::${alert.status.toLowerCase()}`;
    const existing = acc.find(
      (item) => `${item.title.trim().toLowerCase()}::${item.severity.toLowerCase()}::${item.status.toLowerCase()}` === key
    );
    if (existing) {
      existing.repeatCount += 1;
      if (new Date(alert.created_at).getTime() > new Date(existing.created_at).getTime()) {
        existing.created_at = alert.created_at;
        existing.id = alert.id;
      }
      return acc;
    }
    acc.push({ ...alert, repeatCount: 1 });
    return acc;
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">

      {/* ── Hero Header Strip ── */}
      <div className="relative bg-[#0B1F29] rounded-2xl overflow-hidden ring-1 ring-black/5 p-5 sm:p-6">
        {/* Decorative blobs */}

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <div className="flex items-center gap-3 mb-1.5">
              <h1 className="text-2xl font-semibold text-white tracking-[-0.02em]">Operations Intelligence</h1>
              {allStale && freshness?.newest_at ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-400/15 border border-amber-300/30 rounded-full">
                  <i aria-hidden="true" className="ri-time-line text-amber-300 text-xs"></i>
                  <span className="text-xs font-semibold text-amber-200">Data from {shortDate(freshness.newest_at)}</span>
                </div>
              ) : isRealtimeConnected && stats.totalMetrics > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/15 border border-emerald-400/30 rounded-full">
                  <div aria-hidden="true" className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></div>
                  <span className="text-xs font-semibold text-emerald-300">Live</span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-white/65 text-sm">
              <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
              <span className="text-white/20">·</span>
              <span className="flex items-center gap-1">
                <i className="ri-time-line"></i>
                {freshness?.newest_at
                  ? `Latest reading ${timeAgo(freshness.newest_at)}`
                  : `Refreshed ${formatLastUpdated(lastUpdated)}`}
              </span>
            </div>
            {/* Quick stats row */}
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              {[
                { label: 'Metrics', value: stats.totalMetrics, icon: 'ri-line-chart-line', color: 'text-cyan-300' },
                { label: 'Alerts', value: stats.activeAlerts, icon: 'ri-alarm-warning-line', color: stats.activeAlerts > 0 ? 'text-amber-300' : 'text-emerald-300' },
                { label: 'Avg Health', value: healthLabel, icon: 'ri-heart-pulse-line', color: 'text-cyan-200' },
              ].map((stat) => (
                <div key={stat.label} className="flex items-center gap-2 bg-white/[0.06] border border-white/10 rounded-full px-3.5 py-1.5">
                  <i aria-hidden="true" className={`${stat.icon} ${stat.color} text-sm`}></i>
                  <span className={`text-base font-bold tabular-nums ${stat.color}`}>{stat.value}</span>
                  <span className="text-white/65 text-sm">{stat.label}</span>
                </div>
              ))}
            </div>
          </div>
          <Link
            to="/dashboard/aim"
            className="self-start md:self-auto flex items-center gap-2 h-11 px-5 bg-white text-[#0B1F29] font-semibold rounded-full hover:bg-cyan-50 transition-colors whitespace-nowrap text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <i aria-hidden="true" className="ri-sparkling-line text-base text-cyan-700"></i>
            Launch AIM
          </Link>
        </div>
      </div>

      <DataFreshnessNotice freshness={freshness} />

      <GettingStartedChecklist />

      <OperationalTrustPanel
        title="Dashboard signals are based on live metric history"
        subtitle="Use this panel to verify freshness and understand what is feeding the operating view before acting on alerts or KPI movement."
        chips={[
          { label: 'Page refreshed', value: formatLastUpdated(lastUpdated), tone: 'teal' },
          { label: 'Trend Series', value: `${stats.metricTrendSeries.length} live`, tone: 'emerald' },
          { label: 'KPI Grid', value: `${stats.kpiHealthGrid.length} tracked`, tone: 'slate' },
        ]}
        note="Lineage for the primary dashboard metrics follows the live SigmaSense path: Data Integration → Data Mapping → ETL Pipelines → Metrics → Dashboard. If a widget is empty, it usually means there is not enough recent metric history yet."
      />

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            title: 'Total Metrics', value: stats.totalMetrics,
            subtitle: 'Tracked across all processes', icon: 'ri-line-chart-line',
            iconBg: 'bg-cyan-700', accent: 'bg-cyan-600',
            trend: stats.totalMetrics > 0 ? { value: `${stats.totalMetrics} active`, up: true } : null,
          },
          {
            title: 'Active Alerts', value: stats.activeAlerts,
            subtitle: stats.activeAlerts > 0 ? 'Require attention' : stats.totalMetrics === 0 ? 'Nothing measured yet' : 'All systems normal',
            icon: 'ri-alert-line',
            iconBg: stats.activeAlerts > 0 ? 'bg-red-600' : 'bg-emerald-600',
            accent: stats.activeAlerts > 0 ? 'bg-red-500' : 'bg-emerald-500',
            trend: null,
          },
          {
            title: 'Avg KPI Health', value: scoredCount > 0 ? `${stats.avgMetricValue.toFixed(1)}%` : '—',
            subtitle: scoredCount > 0
              ? `Attainment across ${scoredCount} metric${scoredCount === 1 ? '' : 's'} with targets`
              : 'Set targets on metrics to score their health',
            icon: 'ri-speed-up-line',
            iconBg: 'bg-teal-700', accent: 'bg-teal-600',
            trend: null,
          },
          {
            title: 'Completed Actions', value: stats.completedActions,
            subtitle: `${stats.completedForecasts} forecasts · ${stats.pendingRecommendations} pending recs`,
            icon: 'ri-checkbox-circle-line',
            iconBg: 'bg-indigo-600', accent: 'bg-indigo-500',
            trend: stats.completedActions > 0 ? { value: `${stats.completedActions} resolved`, up: true } : null,
          },
        ].map((card, i) => (
          <motion.div key={card.title} custom={i} variants={cardVariants} initial="hidden" animate="show">
            <StatCard {...card} />
          </motion.div>
        ))}
      </div>

      {/* ── Trend Chart + AI Alert Panel ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

        {/* Trend Chart — 2/3 */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-5 sm:p-6" style={{ minHeight: '340px' }}>
          <MetricTrendChart series={stats.metricTrendSeries} />
        </div>

        {/* AI Alert Panel — 1/3 */}
        <div className="bg-[#0B1F29] rounded-2xl ring-1 ring-black/5 p-5 flex flex-col relative overflow-hidden">

          <div className="relative z-10 flex flex-col h-full">
            <div className="flex items-center gap-3 mb-4">
              <div aria-hidden="true" className="w-9 h-9 bg-cyan-100 rounded-xl flex items-center justify-center flex-shrink-0">
                <i className="ri-sparkling-line text-cyan-700 text-base"></i>
              </div>
              <div>
                <h2 className="text-base font-semibold text-white leading-tight">AI Alerts</h2>
                <p className="text-brand-300 text-xs">Live intelligence feed</p>
              </div>
            </div>

            {/* Summary pills */}
            <div className="flex gap-2 mb-4">
              {[
                { count: stats.activeAnomalies, label: 'Anomalies' },
                { count: stats.pendingRecommendations, label: 'Pending Recs' },
                { count: stats.completedForecasts, label: 'Forecasts' },
              ].map((item) => (
                <div key={item.label} className="flex-1 bg-white/8 rounded-premium px-2 py-2 text-center border border-white/10">
                  <p className="text-lg font-bold text-white tabular-nums">{item.count}</p>
                  <p className="text-brand-400 text-xs mt-0.5 leading-tight">{item.label}</p>
                </div>
              ))}
            </div>

            {/* Alert list */}
            <div className="flex-1 space-y-2 overflow-y-auto">
              {dedupedRecentAlerts.length > 0 ? (
                dedupedRecentAlerts.slice(0, 4).map((alert) => {
                  const sev = {
                    critical: { bg: 'bg-red-400/20', text: 'text-red-300', icon: 'ri-alert-line' },
                    high:     { bg: 'bg-amber-400/20', text: 'text-amber-300', icon: 'ri-error-warning-line' },
                    medium:   { bg: 'bg-cyan-400/20', text: 'text-cyan-200', icon: 'ri-information-line' },
                    low:      { bg: 'bg-emerald-400/20', text: 'text-emerald-300', icon: 'ri-checkbox-circle-line' },
                  }[alert.severity as string] ?? { bg: 'bg-white/10', text: 'text-white', icon: 'ri-notification-line' };

                  return (
                    <div key={alert.id} className="bg-white/8 rounded-premium p-3 border border-white/10 hover:bg-white/12 transition-colors cursor-pointer">
                      <div className="flex items-start gap-2.5">
                        <div className={`w-7 h-7 ${sev.bg} rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5`}>
                          <i className={`${sev.icon} ${sev.text} text-sm`}></i>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-xs font-semibold leading-snug line-clamp-2">{alert.title}</p>
                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            <span className={`px-1.5 py-0.5 ${sev.bg} ${sev.text} rounded text-xs font-semibold capitalize`}>
                              {alert.severity}
                            </span>
                            {alert.repeatCount > 1 && (
                              <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-white/10 text-brand-300">
                                {alert.repeatCount}×
                              </span>
                            )}
                            <span className="text-brand-300 text-xs">
                              {new Date(alert.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="bg-white/8 rounded-premium p-4 border border-white/10 text-center">
                  <div className="w-8 h-8 bg-emerald-400/20 rounded-premium flex items-center justify-center mx-auto mb-2">
                    <i className="ri-checkbox-circle-line text-emerald-300 text-lg"></i>
                  </div>
                  <p className="text-white text-xs font-bold">{stats.totalMetrics === 0 ? 'Nothing to watch yet' : 'All Systems Normal'}</p>
                  <p className="text-slate-500 text-sm mt-0.5">{stats.totalMetrics === 0 ? 'Alerts start once metrics have readings' : 'No active alerts'}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  navigate('/dashboard/ai-insights');
                  window.location.assign('/dashboard/ai-insights');
                }}
                className="w-full flex items-center justify-center gap-2 h-11 px-4 bg-white text-[#0B1F29] font-semibold rounded-full hover:bg-cyan-50 transition-colors text-sm whitespace-nowrap cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <i className="ri-arrow-right-line"></i>
                View All Insights
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── KPI Health Grid ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-[#0B1F29] tracking-[-0.01em]">KPI Health Grid</h2>
            <p className="text-slate-500 text-sm mt-0.5">Real-time status of all tracked metrics vs targets</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-4 text-xs">
              {[
                { dot: 'bg-emerald-500', label: 'On Track ≥90%' },
                { dot: 'bg-amber-500', label: 'At Risk 70–89%' },
                { dot: 'bg-red-500', label: 'Critical <70%' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <div className={`w-2 h-2 rounded-full ${item.dot}`}></div>
                  <span className="text-brand-400 font-medium">{item.label}</span>
                </div>
              ))}
            </div>
            <Link
              to="/dashboard/kpi-scorecards"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-background hover:bg-brand-50 border border-border rounded-premium text-xs font-semibold text-brand-600 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className="ri-bar-chart-box-line text-sm"></i>
              KPI Scorecards
            </Link>
          </div>
        </div>
        <KPIHealthGrid items={stats.kpiHealthGrid} />
      </div>

      {/* ── Recent Metrics + Quick Actions ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* Recent Metrics */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-brand-900">Recent Data Points</h2>
            <Link to="/dashboard/metrics" className="text-xs font-bold text-ai-600 hover:text-ai-700 cursor-pointer whitespace-nowrap">
              View All →
            </Link>
          </div>
          <div className="space-y-2">
            {stats.recentMetrics.length > 0 ? (
              stats.recentMetrics.map((metric) => (
                <div key={metric.id} className="flex items-center justify-between p-3 bg-background rounded-premium hover:bg-brand-50 transition-colors cursor-pointer group border border-transparent hover:border-border">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-brand-800 group-hover:text-ai-600 transition-colors truncate">{metric.name}</p>
                    <p className="text-xs text-brand-400 mt-0.5">
                      {new Date(metric.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0 ml-3">
                    <p className="text-base font-bold text-brand-900 tabular-nums">{metric.value.toFixed(1)}</p>
                    {metric.unit && <p className="text-xs text-brand-400">{metric.unit}</p>}
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8">
                <div className="w-12 h-12 bg-brand-50 rounded-premium-lg flex items-center justify-center mx-auto mb-3 border border-border">
                  <i className="ri-line-chart-line text-brand-300 text-xl"></i>
                </div>
                <p className="text-brand-400 text-sm">No metric data yet</p>
                <Link to="/dashboard/metrics" className="text-ai-600 hover:text-ai-700 font-bold text-xs mt-2 inline-block cursor-pointer">
                  Add your first metric →
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,42,54,0.04)] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-brand-900">Quick Actions</h2>
            <span className="text-xs text-brand-400">6 tools</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { to: '/dashboard/dmaic',              icon: 'ri-flow-chart',            label: 'New DMAIC Project',   iconBg: 'from-sapphire-500 to-sapphire-600', text: 'text-sapphire-700', bg: 'hover:bg-sapphire-50' },
              { to: '/dashboard/data-integration',   icon: 'ri-database-2-line',       label: 'Connect Data Source', iconBg: 'from-ai-500 to-ai-600',            text: 'text-ai-700',       bg: 'hover:bg-ai-50' },
              { to: '/dashboard/advanced-forecasting', icon: 'ri-line-chart-line',     label: 'Run Forecast',        iconBg: 'from-violet-500 to-violet-600',    text: 'text-violet-700',   bg: 'hover:bg-violet-50' },
              { to: '/dashboard/anomaly-detection',  icon: 'ri-radar-line',            label: 'Anomaly Scan',        iconBg: 'from-amber-500 to-amber-600',      text: 'text-amber-700',    bg: 'hover:bg-amber-50' },
              { to: '/dashboard/automation-rules',   icon: 'ri-robot-line',            label: 'Automation Rules',    iconBg: 'from-emerald-500 to-emerald-600',  text: 'text-emerald-700',  bg: 'hover:bg-emerald-50' },
              { to: '/dashboard/benchmarking',       icon: 'ri-bar-chart-grouped-line', label: 'Benchmarking',       iconBg: 'from-rose-500 to-rose-600',        text: 'text-rose-700',     bg: 'hover:bg-rose-50' },
            ].map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className={`flex items-center gap-3 p-3 rounded-xl border border-border/60 ${action.bg} hover:border-border hover:shadow-elevation-1 transition-all duration-200 group cursor-pointer`}
              >
                <div className={`w-8 h-8 bg-gradient-to-br ${action.iconBg} rounded-lg flex items-center justify-center group-hover:scale-110 transition-transform shadow-elevation-1 flex-shrink-0`}>
                  <i className={`${action.icon} text-white text-sm`}></i>
                </div>
                <span className={`text-xs font-semibold ${action.text} leading-tight`}>{action.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

    </div>
  );
}
