import React, { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useAIMData } from '../../hooks/useAIMData';
import EnhancedQueryEngine from './components/EnhancedQueryEngine';
import PredictiveAlertsPanel from './components/PredictiveAlertsPanel';
import OverviewSection from './components/OverviewSection';
import RecommendationsSection from './components/RecommendationsSection';
import ImpactSection from './components/ImpactSection';
import DecisionSupportSection from './components/DecisionSupportSection';
import ActionCenterSection from './components/ActionCenterSection';
import InsightHistorySection from './components/InsightHistorySection';
import ReportsSection from './components/ReportsSection';

type Section =
  | 'overview'
  | 'recommendations'
  | 'forecasts'
  | 'decision'
  | 'action'
  | 'alerts'
  | 'ask'
  | 'history'
  | 'reports';

const SECTION_IDS: Section[] = ['overview', 'recommendations', 'forecasts', 'decision', 'action', 'alerts', 'ask', 'history', 'reports'];

type BriefingLens = 'executive' | 'operations' | 'quality';

const AIMPage: React.FC = () => {
  const { userRole } = useAuth();
  const aimStats = useAIMData();
  // ?section=decision etc. opens a section directly (used by links in AIM).
  const [activeSection, setActiveSection] = useState<Section>(() => {
    const requested = new URLSearchParams(window.location.search).get('section');
    return (requested && SECTION_IDS.includes(requested as Section) ? requested : 'overview') as Section;
  });
  const [isQuickAskOpen, setIsQuickAskOpen] = useState(false);
  const [isRailMinimized, setIsRailMinimized] = useState(false);
  const [briefingLens, setBriefingLens] = useState<BriefingLens>('operations');

  useEffect(() => {
    const saved = localStorage.getItem('aim_quick_ask_minimized');
    if (saved === 'false') {
      setIsRailMinimized(false);
    } else if (saved === 'true') {
      setIsRailMinimized(true);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('aim_quick_ask_minimized', String(isRailMinimized));
  }, [isRailMinimized]);

  useEffect(() => {
    const defaultLens: BriefingLens =
      userRole === 'admin' || userRole === 'org_leader'
        ? 'executive'
        : userRole === 'process_owner'
          ? 'operations'
          : 'quality';
    setBriefingLens(defaultLens);
  }, [userRole]);

  const formatLastRefresh = (date: Date | null) => {
    if (!date) return 'Never';
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return date.toLocaleDateString();
  };

  const formatCurrency = (value: number) => {
    if (value >= 1000000) return `$${(value / 1000000).toFixed(1)}M`;
    if (value >= 1000) return `$${(value / 1000).toFixed(0)}K`;
    return `$${value}`;
  };

  const confidenceState =
    aimStats.aiConfidence >= 85
      ? 'Decision-ready'
      : aimStats.aiConfidence >= 70
        ? 'Operationally usable'
        : aimStats.aiConfidence > 0
          ? 'Calibrating'
          : 'Awaiting stronger evidence';

  const impactState =
    aimStats.predictedImpact > 0
      ? 'Per year, as entered on open improvement projects'
      : 'Record expected savings on projects in the Impact section';

  const leadTimeState =
    aimStats.alertLeadTime > 0
      ? 'Average lead time across predictive alerts'
      : 'Lead time appears once active alerts include future breach windows';

  const briefingByLens: Record<
    BriefingLens,
    {
      label: string;
      audience: string;
      headline: string;
      summary: string;
      nextMove: string;
      chips: string[];
    }
  > = {
    executive: {
      label: 'Executive',
      audience: 'Board, COO, service-line leadership',
      headline: 'Focus on exposure, readiness, and where intervention is worth executive attention.',
      summary:
        aimStats.predictiveAlertsCount > 0
          ? `${aimStats.predictiveAlertsCount} live signals are under AIM review. Confidence is currently ${confidenceState.toLowerCase()}, so leadership should use AIM to prioritize where escalation or sponsorship is needed most.`
          : 'AIM is monitoring the operation without a concentrated escalation signal right now. Use the workspace to confirm whether exposure is stable or still building.',
      nextMove:
        aimStats.decisionReadiness === 'Action-ready'
          ? 'Review the top recommendation and confirm executive sponsorship, staffing support, or budget clearance.'
          : 'Use Decision Support and Predictive Alerts to confirm where leadership attention will unblock the most value.',
      chips: ['Executive risk view', 'Escalation readiness', 'Value at stake'],
    },
    operations: {
      label: 'Operations',
      audience: 'Process owners and operating managers',
      headline: 'Focus on what is changing, what is actionable, and what needs a local operator review.',
      summary:
        aimStats.actionCenterCount > 0
          ? `${aimStats.actionCenterCount} tracked work items are already connected to AIM. Use this lens to decide what should move into execution, what needs verification, and where signal pressure is still directional.`
          : 'AIM is monitoring signals and surfacing watch conditions, but execution work is still thin. This lens helps operators decide what should be watched, reviewed, or converted into tracked work.',
      nextMove:
        aimStats.recommendationsCount > 0
          ? 'Validate the strongest recommendation against local capacity, then push the best next move into tracked execution.'
          : 'Review the recommendation readiness and predictive alerts sections to see which signals are closest to becoming action-ready.',
      chips: ['Operator queue', 'Execution posture', 'Next best move'],
    },
    quality: {
      label: 'Quality',
      audience: 'Quality, safety, and compliance leaders',
      headline: 'Focus on evidence strength, risk concentration, and where more validation is needed before action.',
      summary:
        aimStats.evidenceCoverage >= 60
          ? `AIM currently has ${aimStats.evidenceSignals}/5 live evidence classes feeding the workspace. Use this lens to test whether the signal is strong enough for intervention or still needs corroboration.`
          : 'AIM is connected, but the evidence stack is still developing. This lens helps quality leaders distinguish directional guidance from stronger recommendation-grade evidence.',
      nextMove:
        aimStats.aiConfidence >= 70
          ? 'Inspect the supporting evidence and close the loop by validating whether completed work produced the expected outcome.'
          : 'Stay in monitor-and-review mode until confidence improves or fresh corroborating data arrives.',
      chips: ['Evidence coverage', 'Validation posture', 'Outcome proof'],
    },
  };

  const activeBriefing = briefingByLens[briefingLens];

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return <OverviewSection />;
      case 'recommendations':
        return <RecommendationsSection />;
      case 'forecasts':
        return <ImpactSection />;
      case 'decision':
        return <DecisionSupportSection />;
      case 'action':
        return <ActionCenterSection />;
      case 'alerts':
        return <PredictiveAlertsPanel />;
      case 'ask':
        return <EnhancedQueryEngine />;
      case 'history':
        return <InsightHistorySection />;
      case 'reports':
        return <ReportsSection />;
      default:
        return <OverviewSection />;
    }
  };

  const navItems: { id: Section; icon: string; label: string; badge: string | null; badgeLabel?: string | null; pulse: boolean }[] = [
    { id: 'overview', icon: 'ri-dashboard-3-line', label: 'Overview', badge: null, badgeLabel: null, pulse: false },
    {
      id: 'recommendations',
      icon: 'ri-lightbulb-line',
      label: 'Recommendations',
      badge: aimStats.recommendationsCount > 0 ? aimStats.recommendationsCount.toString() : null,
      badgeLabel: null,
      pulse: aimStats.recommendationsPulse,
    },
    { id: 'forecasts', icon: 'ri-line-chart-line', label: 'Impact', badge: null, badgeLabel: null, pulse: false },
    { id: 'decision', icon: 'ri-compass-3-line', label: 'Decision Support', badge: null, badgeLabel: null, pulse: false },
    {
      id: 'action',
      icon: 'ri-task-line',
      label: 'Action Center',
      badge: null,
      badgeLabel: null,
      pulse: aimStats.actionPulse,
    },
    {
      id: 'alerts',
      icon: 'ri-alarm-warning-line',
      label: 'Predictive Alerts',
      badge: aimStats.predictiveAlertsNewCount > 0 ? aimStats.predictiveAlertsNewCount.toString() : null,
      badgeLabel: aimStats.predictiveAlertsNewCount > 0 ? 'New' : null,
      pulse: aimStats.alertsPulse,
    },
    { id: 'ask', icon: 'ri-chat-voice-line', label: 'Ask AIM', badge: null, badgeLabel: null, pulse: false },
    { id: 'history', icon: 'ri-history-line', label: 'Insight History', badge: null, badgeLabel: null, pulse: false },
    { id: 'reports', icon: 'ri-file-chart-line', label: 'Reports', badge: null, badgeLabel: null, pulse: false },
  ];

  const isFocusSection = activeSection === 'ask';
  const workspaceGridClass = isFocusSection || isRailMinimized
    ? 'max-w-[1400px]'
    : 'max-w-[1700px] xl:grid-cols-[minmax(0,1fr)_340px]';

  return (
    <div className="-m-4 sm:-m-6 lg:-m-8">
      <div className="min-w-0">
        <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-[1700px] items-center gap-4 px-4 sm:px-6 lg:px-8">
            <nav aria-label="AIM sections" className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
              {navItems.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveSection(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm transition-colors ${
                      active ? 'border-cyan-600 font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <i aria-hidden="true" className={`${item.icon} text-base ${active ? 'text-cyan-700' : 'text-slate-400'}`}></i>
                    <span className="whitespace-nowrap">{item.label}</span>
                    {item.badge && !aimStats.loading && (
                      <span className={`rounded-full px-1.5 py-px text-xs font-semibold tabular-nums ${active ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-100 text-slate-600'}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="hidden shrink-0 items-center gap-2 text-xs text-slate-500 xl:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              {aimStats.loading ? 'Loading…' : `${aimStats.dataSourcesCount} sources · refreshed ${formatLastRefresh(aimStats.lastRefreshTime)}`}
            </div>
          </div>
        </div>
        <div className={`mx-auto grid gap-8 p-4 sm:p-6 lg:p-8 ${workspaceGridClass}`}>
          <div className="min-w-0">
            <div className="mb-8 rounded-[36px] border border-ai-200/30 bg-[radial-gradient(circle_at_top_left,_rgba(45,212,191,0.18),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(56,189,248,0.14),_transparent_20%),linear-gradient(135deg,_rgba(15,23,42,0.985),_rgba(17,24,39,0.94))] px-8 py-8 text-white shadow-[0_34px_90px_rgba(15,23,42,0.22)]">
              <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] 2xl:items-start">
                <div className="min-w-0">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="rounded-full border border-ai-300/30 bg-ai-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-ai-200">
                      AIM Workspace
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                      <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse"></span>
                      Live intelligence loop
                    </span>
                  </div>
                  <h1 className="max-w-xl text-[2.2rem] font-bold tracking-[-0.03em] leading-[0.94] text-white lg:text-[2.55rem]">Actionable Intelligence Model</h1>
                  <p className="mt-3 max-w-xl text-sm leading-5 text-brand-100 md:text-sm">
                    SigmaSense&apos;s decision studio for monitoring risk, modeling outcomes, and converting AI guidance into tracked operational work.
                  </p>
                  <div className="mt-5 rounded-[28px] border border-white/10 bg-white/5 p-4 shadow-[0_18px_44px_rgba(15,23,42,0.16)] backdrop-blur-sm">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="max-w-xl">
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-200">Role-Based Briefing</div>
                        <h2 className="mt-2.5 max-w-lg text-base font-semibold tracking-[-0.02em] leading-6 text-white">{activeBriefing.headline}</h2>
                        <p className="mt-2.5 text-sm leading-5 text-brand-100">{activeBriefing.summary}</p>
                        <p className="mt-2.5 text-sm leading-5 text-ai-100">
                          <span className="font-semibold text-white">Next move:</span> {activeBriefing.nextMove}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {activeBriefing.chips.map((chip) => (
                            <span key={chip} className="rounded-full border border-white/10 bg-white/6 px-2.5 py-1 text-xs font-medium text-brand-100">
                              {chip}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 lg:max-w-[238px] lg:justify-end">
                        {(
                          [
                            { id: 'executive', label: 'Executive' },
                            { id: 'operations', label: 'Operations' },
                            { id: 'quality', label: 'Quality' },
                          ] as const
                        ).map((lens) => (
                          <button
                            key={lens.id}
                            onClick={() => setBriefingLens(lens.id)}
                            className={`rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                              briefingLens === lens.id
                                ? 'border-ai-300/40 bg-ai-400/15 text-white'
                                : 'border-white/10 bg-white/5 text-brand-200 hover:bg-white/10'
                            }`}
                          >
                            {lens.label}
                          </button>
                        ))}
                        <div className="w-full rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3 text-left">
                          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">Audience</div>
                          <div className="mt-1.5 text-xs leading-5 font-medium text-white">{activeBriefing.audience}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-[24px] border border-white/10 bg-white/6 p-4 backdrop-blur-sm">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-200">Recommendations</div>
                      <div className="mt-2 text-[2rem] font-bold leading-none">{aimStats.recommendationsCount}</div>
                      <div className="mt-1 text-xs text-brand-200">Open intelligence opportunities</div>
                    </div>
                    <div className="rounded-[24px] border border-white/10 bg-white/6 p-4 backdrop-blur-sm">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-200">Tracked Work</div>
                      <div className="mt-2 text-[2rem] font-bold leading-none">{aimStats.actionCenterCount}</div>
                      <div className="mt-1 text-xs text-brand-200">Linked execution work AIM is monitoring</div>
                    </div>
                    <div className="rounded-[24px] border border-white/10 bg-white/6 p-4 backdrop-blur-sm">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-200">Predictive Alerts</div>
                      <div className="mt-2 text-[2rem] font-bold leading-none">{aimStats.predictiveAlertsCount}</div>
                      <div className="mt-1 text-xs text-brand-200">Signals awaiting review or action</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-brand-200">
                    <span>Data refreshed {formatLastRefresh(aimStats.lastRefreshTime)}</span>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span>{aimStats.dataSourcesCount} sources</span>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span>Confidence: {confidenceState}</span>
                    {aimStats.intelligenceHealth.severity === 'Needs attention' && (
                      <span className="rounded-full bg-amber-400/15 px-2.5 py-1 font-medium text-amber-100" title={aimStats.intelligenceHealth.note}>
                        {aimStats.intelligenceHealth.headline}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {renderSection()}
          </div>

          {!isFocusSection && !isRailMinimized && (
            <aside className="hidden xl:block">
              <div className="sticky top-20 space-y-5">
                  <div className="rounded-[32px] border border-brand-200/80 bg-[linear-gradient(180deg,_rgba(255,255,255,0.98),_rgba(248,250,252,0.98))] p-6 shadow-[0_24px_70px_rgba(15,23,42,0.08)]">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-500">Mission Control</div>
                        <h3 className="mt-2 text-xl font-bold tracking-tight text-brand-900">Quick Ask</h3>
                        <p className="mt-2 text-sm leading-6 text-brand-600">Use AIM as a live operational copilot without leaving the current briefing.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setIsQuickAskOpen(!isQuickAskOpen)}
                          className="w-10 h-10 flex items-center justify-center hover:bg-brand-100 rounded-2xl transition-colors cursor-pointer"
                          title={isQuickAskOpen ? 'Close Quick Ask' : 'Open Quick Ask'}
                        >
                          <i className={`ri-${isQuickAskOpen ? 'subtract' : 'add'}-line text-brand-600 text-lg`}></i>
                        </button>
                        <button
                          onClick={() => setIsRailMinimized(true)}
                          className="w-10 h-10 flex items-center justify-center hover:bg-brand-100 rounded-2xl transition-colors cursor-pointer"
                          title="Minimize rail"
                        >
                          <i className="ri-side-bar-line text-brand-600 text-lg"></i>
                        </button>
                      </div>
                    </div>

                    <div className="mt-5">
                      {isQuickAskOpen ? (
                        <EnhancedQueryEngine compact />
                      ) : (
                        <div className="space-y-4">
                          <div className="rounded-[24px] border border-brand-200 bg-[radial-gradient(circle_at_top,_rgba(45,212,191,0.12),_transparent_35%),linear-gradient(180deg,_#ffffff,_#f8fafc)] px-5 py-8 text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] bg-gradient-to-br from-ai-100 to-ai-200 shadow-[0_14px_34px_rgba(45,212,191,0.14)]">
                              <i className="ri-chat-3-line text-3xl text-ai-600"></i>
                            </div>
                            <p className="mt-4 text-sm font-medium text-brand-700">Ask AIM about risk, throughput, performance, or action priorities.</p>
                            <button
                              onClick={() => setIsQuickAskOpen(true)}
                              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-ai-500 to-ai-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_14px_30px_rgba(20,184,166,0.22)] transition hover:translate-y-[-1px]"
                            >
                              <i className="ri-chat-voice-line"></i>
                              Launch Quick Ask
                            </button>
                          </div>

                          <div className="space-y-3">
                            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-500">Intelligence Metrics</div>
                            {aimStats.loading ? (
                              <div className="space-y-3">
                                {[1, 2, 3].map((i) => (
                                  <div key={i} className="rounded-[24px] border border-brand-200 bg-white p-5">
                                    <div className="mb-2 h-7 w-20 animate-pulse rounded bg-brand-200"></div>
                                    <div className="h-3 w-32 animate-pulse rounded bg-brand-200"></div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <>
                                <div className="rounded-[24px] border border-ai-200/40 bg-gradient-to-br from-ai-50 to-white p-5 shadow-[0_10px_28px_rgba(45,212,191,0.08)]">
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <div className="text-3xl font-bold text-ai-600 mb-1">
                                        {aimStats.aiConfidence > 0 ? `${aimStats.aiConfidence}%` : 'Calibrating'}
                                      </div>
                                      <div className="text-xs text-brand-600 font-medium">AI Confidence Score</div>
                                    </div>
                                    <span className="rounded-full bg-ai-600/10 px-2.5 py-1 text-xs font-semibold text-ai-700">
                                      {confidenceState}
                                    </span>
                                  </div>
                                  <p className="mt-3 text-xs leading-5 text-brand-600">
                                    Confidence blends recommendation evidence, model accuracy, and live signal quality.
                                  </p>
                                </div>
                                <div className="rounded-[24px] border border-sky-200/40 bg-gradient-to-br from-sky-50 to-white p-5 shadow-[0_10px_28px_rgba(14,165,233,0.08)]">
                                  <div className="text-3xl font-bold text-sapphire-600 mb-1">
                                    {aimStats.predictedImpact > 0 ? formatCurrency(aimStats.predictedImpact) : '—'}
                                  </div>
                                  <div className="text-xs text-brand-600 font-medium">Recorded Savings</div>
                                  <p className="mt-3 text-xs leading-5 text-brand-600">
                                    {impactState}
                                  </p>
                                </div>
                                <div className="rounded-[24px] border border-emerald-200/40 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-[0_10px_28px_rgba(16,185,129,0.08)]">
                                  <div className="text-3xl font-bold text-emerald-600 mb-1">
                                    {aimStats.alertLeadTime > 0 ? `${aimStats.alertLeadTime} days` : 'Standby'}
                                  </div>
                                  <div className="text-xs text-brand-600 font-medium">Alert Lead Time</div>
                                  <p className="mt-3 text-xs leading-5 text-brand-600">
                                    {leadTimeState}
                                  </p>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};

export default AIMPage;
