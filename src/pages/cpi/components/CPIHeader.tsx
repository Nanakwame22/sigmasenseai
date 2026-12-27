import { useMemo } from 'react';
import { useCPIData } from '../../../hooks/useCPIData';

export default function CPIHeader() {
  const { domains, intelligenceHealth } = useCPIData();

  // Derive live metrics from real domain snapshot data
  const liveMetrics = useMemo(() => {
    // Domains without source data carry a placeholder risk of 0; treat them as absent.
    const getDomain = (id: string) => domains.find(d => d.domain_id === id && d.has_data !== false);
    const ed = getDomain('ed');
    const beds = getDomain('beds');
    const discharge = getDomain('discharge');
    const staffing = getDomain('staffing');
    const inpatient = getDomain('inpatient');

    return [
      {
        label: 'ED Occupancy',
        value: ed ? `${ed.risk_score}%` : '—',
        trend: ed && ed.risk_score > 70 ? 'up' : 'stable',
        status: ed && ed.risk_score >= 75 ? 'critical' : ed && ed.risk_score >= 55 ? 'warning' : 'good',
      },
      {
        label: 'Avg LOS',
        value: inpatient ? (inpatient.metrics['avg_los'] as string) ?? '—' : '—',
        trend: 'stable',
        status: 'good',
      },
      {
        label: 'Beds Available',
        value: beds ? (beds.metrics['available_beds'] as string) ?? '—' : '—',
        trend: beds && beds.risk_score > 60 ? 'down' : 'stable',
        status: beds && beds.risk_score >= 75 ? 'critical' : beds && beds.risk_score >= 55 ? 'warning' : 'good',
      },
      {
        label: 'Pending Discharges',
        value: discharge ? (discharge.metrics['ready_waiting'] as string) ?? '—' : '—',
        trend: discharge && discharge.risk_score > 50 ? 'up' : 'stable',
        status: discharge && discharge.risk_score >= 75 ? 'critical' : discharge && discharge.risk_score >= 40 ? 'warning' : 'good',
      },
      {
        label: 'Staffing Index',
        value: staffing ? ((staffing.metrics['rn_coverage'] as string) ?? '—') : '—',
        trend: staffing && staffing.risk_score > 50 ? 'down' : 'stable',
        status: staffing && staffing.risk_score >= 75 ? 'critical' : staffing && staffing.risk_score >= 55 ? 'warning' : 'good',
      },
    ] as { label: string; value: string; trend: 'up' | 'down' | 'stable'; status: 'good' | 'warning' | 'critical' }[];
  }, [domains]);

  const statusColor = {
    good: 'text-emerald-400',
    warning: 'text-amber-400',
    critical: 'text-rose-400',
  };

  const trendIcon = {
    up: 'ri-arrow-up-line',
    down: 'ri-arrow-down-line',
    stable: 'ri-subtract-line',
  };


  const latestDomainUpdate = useMemo(() => {
    if (!domains.length) return 'Awaiting live data';
    const latest = domains
      .map((domain) => domain.updated_at)
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];

    if (!latest) return 'Awaiting live data';
    const diffMins = Math.floor((Date.now() - new Date(latest).getTime()) / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return new Date(latest).toLocaleDateString();
  }, [domains]);

  const needsAttention = intelligenceHealth.severity === 'Needs attention';

  return (
    <div className="px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8">
      <div className="theme-static mx-auto max-w-[1600px] rounded-2xl bg-[#0B1F29] p-5 ring-1 ring-black/5 sm:p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-white">Clinical Process Intelligence</h1>
          <p className="text-sm text-white/65">ED flow, inpatient throughput, lab escalation, staffing and discharge, in one view.</p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {liveMetrics.map((metric) => (
            <div key={metric.label} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <div className="text-xs font-medium text-white/55">{metric.label}</div>
              <div className="mt-1 flex items-center gap-1.5">
                {metric.value === '—' ? (
                  <span className="text-sm text-white/40">No data yet</span>
                ) : (
                  <>
                    <span className={`text-lg font-semibold tabular-nums ${statusColor[metric.status]}`}>{metric.value}</span>
                    {metric.trend !== 'stable' && (
                      <i aria-hidden="true" className={`${trendIcon[metric.trend]} text-sm text-white/45`}></i>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/55">
          <span>Domains updated {latestDomainUpdate}</span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>{domains.length} domains</span>
          {needsAttention && (
            <span className="rounded-full bg-amber-400/15 px-2.5 py-1 font-medium text-amber-100" title={intelligenceHealth.note}>
              {intelligenceHealth.headline}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
