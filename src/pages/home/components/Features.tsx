import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import AnimatedCounter from '../../../components/common/AnimatedCounter';

export default function Features() {
  const navigate = useNavigate();
  const [visibleFeatures, setVisibleFeatures] = useState<number[]>([]);
  const featureRefs = useRef<(HTMLDivElement | null)[]>([]);

  const features = [
    {
      number: '01',
      tag: 'Live Monitoring',
      icon: 'ri-pulse-line',
      title: 'Real-Time Metrics Dashboard',
      description: 'See every KPI against its target in one place. Readings come in from your systems, and SigmaSense flags when one slips or stops updating, so problems surface before they grow.',
      gradient: 'from-cyan-500 to-cyan-700',
      accentColor: 'cyan',
      link: '/dashboard/metrics',
      bullets: [
        { icon: 'ri-flashlight-line', text: 'Checks every metric against its target each hour' },
        { icon: 'ri-alarm-warning-line', text: 'Threshold alerts that hold back repeats' },
        { icon: 'ri-bar-chart-grouped-line', text: 'Warns you when a data feed goes quiet' },
      ],
      stats: [
        { label: 'Defect Rate', numValue: 2.3, suffix: '%', decimals: 1, trend: 'down', delta: '↓ 0.8%', color: 'text-teal-600' },
        { label: 'Cycle Time', numValue: 4.2, suffix: 'h', decimals: 1, trend: 'down', delta: '↓ 12%', color: 'text-teal-600' },
        { label: 'Yield', numValue: 97.8, suffix: '%', decimals: 1, trend: 'up', delta: '↑ 3.2%', color: 'text-green-600' },
      ],
      bars: [65, 45, 75, 55, 85, 70, 90, 80, 95, 88, 92, 85],
      imageType: 'dashboard',
    },
    {
      number: '02',
      tag: 'AI Intelligence',
      icon: 'ri-brain-line',
      title: 'AI-Powered Root Cause Analysis',
      description: 'Stop guessing why KPIs are slipping. SigmaSense looks for the factors that move with your KPI and ranks them, so your team starts the investigation in the right place.',
      gradient: 'from-teal-500 to-emerald-600',
      accentColor: 'teal',
      link: '/dashboard/root-cause',
      bullets: [
        { icon: 'ri-focus-3-line', text: 'Correlation across the metrics you track' },
        { icon: 'ri-shield-check-line', text: 'A strength score for each likely cause' },
        { icon: 'ri-git-branch-line', text: 'Fishbone diagrams and 5 Whys built in' },
      ],
      causes: [
        { rank: 1, label: 'Staff Count Correlation', score: 85 },
        { rank: 2, label: 'Time of Day Pattern', score: 72 },
        { rank: 3, label: 'Department Variance', score: 61 },
      ],
      analysisStats: [
        { label: 'Top cause strength', numValue: 85, suffix: '%', decimals: 0 },
        { label: 'Causes ranked', numValue: 3, decimals: 0 },
      ],
      imageType: 'analysis',
    },
    {
      number: '03',
      tag: 'Predictive Engine',
      icon: 'ri-flask-line',
      title: 'Forecasts & What-If',
      description: 'Forecast where a KPI is heading and test a change on paper before you make it. Compare a proposed scenario with today\'s numbers before you commit.',
      gradient: 'from-cyan-600 to-teal-600',
      accentColor: 'cyan',
      link: '/dashboard/simulations',
      bullets: [
        { icon: 'ri-loop-right-line', text: '30-day forecasts from your own history' },
        { icon: 'ri-line-chart-line', text: 'A 95% likely range, not just one number' },
        { icon: 'ri-compare-line', text: 'Scenarios compared with current performance' },
      ],
      simStats: [
        { label: 'Forecast', numValue: 32.5, decimals: 1 },
        { label: 'Upper range', numValue: 45.2, decimals: 1 },
        { label: 'Days ahead', numValue: 30, suffix: '', decimals: 0 },
      ],
      simBars: [20, 35, 50, 70, 85, 95, 90, 75, 55, 40, 25, 15],
      imageType: 'simulation',
    },
    {
      number: '04',
      tag: 'Methodology',
      icon: 'ri-flow-chart',
      title: 'DMAIC Methodology',
      description: 'The Six Sigma framework, built into the workspace. Each phase guides your team through the right steps, and a project moves on only when the work for that phase is done.',
      gradient: 'from-emerald-500 to-teal-600',
      accentColor: 'emerald',
      link: '/dashboard/dmaic',
      bullets: [
        { icon: 'ri-map-pin-line', text: 'Phase checks before a project moves on' },
        { icon: 'ri-file-chart-line', text: 'Export a project to PDF, CSV or Excel' },
        { icon: 'ri-team-line', text: 'Stakeholders and actions tracked per project' },
      ],
      projects: [
        { title: 'Reduce ED Wait Times', progress: 75, status: 'Analyze', color: 'bg-cyan-500' },
        { title: 'Improve Lab Yield', progress: 100, status: 'Complete', color: 'bg-green-500' },
      ],
      phases: ['D', 'M', 'A', 'I', 'C'],
      imageType: 'dmaic',
    },
  ];

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const index = featureRefs.current.indexOf(entry.target as HTMLDivElement);
            if (index !== -1 && !visibleFeatures.includes(index)) {
              setVisibleFeatures((prev) => [...prev, index]);
            }
          }
        });
      },
      { threshold: 0.15 }
    );
    featureRefs.current.forEach((ref) => { if (ref) observer.observe(ref); });
    // Never leave charts empty: reduced motion shows final state now, others after a short safety delay.
    const all = features.map((_, i) => i);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) setVisibleFeatures(all);
    const safety = window.setTimeout(() => setVisibleFeatures(all), 4000);
    return () => { observer.disconnect(); window.clearTimeout(safety); };
  }, []);

  return (
    <section id="features" className="pm-section bg-[#F8FAFC] overflow-hidden">
      <div className="pm-container">

        {/* Section Header */}
        <div className="text-center mb-16 lg:mb-24 max-w-3xl mx-auto" data-reveal>
          <div className="inline-flex items-center gap-2 bg-teal-50 border border-teal-200/60 text-teal-700 px-4 py-1.5 rounded-full text-sm font-medium mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse inline-block"></span>
            Powerful Features
          </div>
          <h2 className="font-display text-5xl lg:text-6xl font-semibold tracking-[-0.03em] tracking-tight text-gray-900 mb-5 leading-tight">
            Real-time intelligence for{' '}
            <span className="bg-gradient-to-r from-teal-500 via-cyan-500 to-cyan-500 bg-clip-text text-transparent">
              mission-critical KPIs
            </span>
          </h2>
          <p className="text-xl text-gray-500 leading-relaxed max-w-2xl mx-auto">
            Monitors live performance, detects variations early, helps uncover root causes, estimates the impact of improvements, and alerts your team before a KPI slips.
          </p>
        </div>

        {/* Feature Blocks */}
        <div className="space-y-28 lg:space-y-36">
          {features.map((feature, index) => {
            const isVisible = visibleFeatures.includes(index);
            const isReversed = index % 2 === 1;

            return (
              <div
                key={index}
                ref={(el) => { featureRefs.current[index] = el; }}
                data-reveal
              >
                <div className={`grid lg:grid-cols-2 gap-12 xl:gap-20 items-center ${isReversed ? 'lg:grid-flow-dense' : ''}`}>

                  {/* ── Text Side ── */}
                  <div className={`space-y-8 ${isReversed ? 'lg:col-start-2' : ''}`}>
                    <div className="flex items-center gap-4">
                      <span className="text-xs font-semibold tracking-widest text-cyan-700 tabular-nums">{feature.number}</span>
                      <div className={`h-px flex-1 max-w-[40px] bg-gradient-to-r ${feature.gradient}`}></div>
                      <span className="pm-eyebrow">{feature.tag}</span>
                    </div>

                    <div>
                      <div className={`w-14 h-14 flex items-center justify-center rounded-2xl bg-gradient-to-br ${feature.gradient} shadow-lg mb-6`}>
                        <i className={`${feature.icon} text-2xl text-white`}></i>
                      </div>
                      <h3 className="text-3xl xl:text-[2.5rem] font-semibold tracking-[-0.02em] text-[#0B1F29] leading-tight mb-4">{feature.title}</h3>
                      <p className="text-lg text-slate-600 leading-relaxed">{feature.description}</p>
                    </div>

                    {/* Bullet points */}
                    <ul className="space-y-3">
                      {feature.bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-3">
                          <div className={`w-8 h-8 flex items-center justify-center rounded-lg bg-gradient-to-br ${feature.gradient} flex-shrink-0 mt-0.5`}>
                            <i className={`${b.icon} text-sm text-white`}></i>
                          </div>
                          <span className="text-slate-700 text-base leading-relaxed pt-1">{b.text}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      onClick={() => navigate(feature.link)}
                      className={`group inline-flex items-center gap-2 px-7 py-3.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r ${feature.gradient} shadow-md hover:shadow-lg hover:opacity-90 transition-all cursor-pointer whitespace-nowrap`}
                    >
                      Explore Feature
                      <i className="ri-arrow-right-line transition-transform group-hover:translate-x-1"></i>
                    </button>
                  </div>

                  {/* ── Visual Card Side ── */}
                  <div
                    className={`${isReversed ? 'lg:col-start-1 lg:row-start-1' : ''}`}
                    onClick={() => navigate(feature.link)}
                  >
                    <div className="relative cursor-pointer group">
                      {/* Glow layer */}
                      <div className={`absolute -inset-1 bg-gradient-to-br ${feature.gradient} rounded-3xl opacity-10 group-hover:opacity-20 transition-opacity duration-500 blur-xl`}></div>

                      <div className="relative bg-white border border-gray-100/80 rounded-3xl p-7 overflow-hidden transition-all duration-500 group-hover:scale-[1.015] group-hover:border-gray-200">

                        {/* Top bar of card */}
                        <div className="flex items-center justify-between mb-6">
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 rounded-full bg-red-400/70"></div>
                            <div className="w-3 h-3 rounded-full bg-yellow-400/70"></div>
                            <div className="w-3 h-3 rounded-full bg-green-400/70"></div>
                          </div>
                          <div className={`flex items-center gap-1.5 bg-gradient-to-r ${feature.gradient} text-white text-xs font-semibold px-3 py-1 rounded-full`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-white/80 animate-pulse inline-block"></span>
                            Live
                          </div>
                        </div>

                        {/* === Dashboard Visual === */}
                        {feature.imageType === 'dashboard' && (
                          <div className="space-y-5">
                            <div className="grid grid-cols-3 gap-3">
                              {feature.stats?.map((stat, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-2xl bg-gradient-to-br from-slate-50 to-gray-50 border border-gray-100 p-4 transition-all duration-700"
                                  style={{ transitionDelay: `${idx * 100}ms`, opacity: isVisible ? 1 : 0, transform: isVisible ? 'translateY(0)' : 'translateY(12px)' }}
                                >
                                  <div className="text-xs text-gray-400 mb-1.5 font-medium">{stat.label}</div>
                                  <div className="text-2xl font-bold text-gray-900 mb-1">
                                    <AnimatedCounter
                                      value={stat.numValue}
                                      suffix={stat.suffix}
                                      decimals={stat.decimals}
                                      isVisible={isVisible}
                                      delay={idx * 120}
                                      duration={1600}
                                    />
                                  </div>
                                  <div className={`text-xs font-semibold ${stat.color}`}>{stat.delta}</div>
                                </div>
                              ))}
                            </div>
                            <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-gray-50 border border-gray-100 p-5">
                              <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-semibold text-gray-700">KPI Performance Trend</span>
                                <div className="flex items-center gap-1.5">
                                  {['30d', '60d', '90d'].map((t, i) => (
                                    <span key={i} className={`text-xs px-2 py-0.5 rounded-md font-medium cursor-pointer ${i === 2 ? 'bg-teal-500 text-white' : 'text-gray-400 hover:text-gray-600'}`}>{t}</span>
                                  ))}
                                </div>
                              </div>
                              <div className="h-36 flex items-end gap-1">
                                {feature.bars?.map((height, idx) => (
                                  <div
                                    key={idx}
                                    className={`flex-1 bg-gradient-to-t ${feature.gradient} rounded-t-lg transition-all duration-1000`}
                                    style={{ height: isVisible ? `${height}%` : '4%', transitionDelay: `${idx * 50 + 200}ms` }}
                                  ></div>
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="flex items-center gap-2 bg-green-50 border border-green-100 rounded-xl px-4 py-2.5 flex-1">
                                <i className="ri-checkbox-circle-line text-green-500"></i>
                                <span className="text-xs font-semibold text-green-700">All alerts nominal</span>
                              </div>
                              <div className="flex items-center gap-2 bg-teal-50 border border-teal-100 rounded-xl px-4 py-2.5 flex-1">
                                <i className="ri-refresh-line text-teal-500 animate-spin" style={{ animationDuration: '3s' }}></i>
                                <span className="text-xs font-semibold text-teal-700">Live sync active</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* === Root Cause Visual === */}
                        {feature.imageType === 'analysis' && (
                          <div className="space-y-4">
                            <div className="flex items-center gap-3 rounded-2xl bg-teal-50 border border-teal-100 px-5 py-3.5 mb-5">
                              <i className="ri-robot-2-line text-teal-500 text-xl"></i>
                              <div>
                                <div className="text-xs font-bold text-teal-800">AI Analysis Complete</div>
                                <div className="text-xs text-teal-500">3 causal factors identified with statistical significance</div>
                              </div>
                            </div>
                            {feature.causes?.map((cause, idx) => (
                              <div
                                key={idx}
                                className="rounded-2xl bg-gradient-to-br from-slate-50 to-gray-50 border border-gray-100 p-5 transition-all duration-700"
                                style={{ transitionDelay: `${idx * 120}ms`, opacity: isVisible ? 1 : 0, transform: isVisible ? 'translateX(0)' : 'translateX(-16px)' }}
                              >
                                <div className="flex items-center justify-between mb-3">
                                  <div className="flex items-center gap-3">
                                    <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${feature.gradient} flex items-center justify-center text-white text-xs font-bold`}>#{cause.rank}</div>
                                    <span className="text-sm font-semibold text-gray-800">{cause.label}</span>
                                  </div>
                                  <span className="text-sm font-bold text-gray-900">{cause.score}%</span>
                                </div>
                                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full bg-gradient-to-r ${feature.gradient} rounded-full transition-all duration-1200`}
                                    style={{ width: isVisible ? `${cause.score}%` : '0%', transitionDelay: `${idx * 150 + 300}ms` }}
                                  ></div>
                                </div>
                              </div>
                            ))}
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              {feature.analysisStats?.map((stat, idx) => (
                                <div key={idx} className="rounded-xl bg-slate-50 border border-gray-100 p-3 text-center">
                                  <div className="text-xl font-bold text-gray-900">
                                    <AnimatedCounter
                                      value={stat.numValue}
                                      suffix={stat.suffix}
                                      decimals={stat.decimals}
                                      isVisible={isVisible}
                                      delay={idx * 200 + 400}
                                      duration={1400}
                                    />
                                  </div>
                                  <div className="text-xs text-gray-400 mt-0.5">{stat.label}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* === Simulation Visual === */}
                        {feature.imageType === 'simulation' && (
                          <div className="space-y-5">
                            <div className="grid grid-cols-3 gap-3">
                              {feature.simStats?.map((stat, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-2xl bg-gradient-to-br from-cyan-50 to-cyan-50 border border-cyan-100/60 p-4 text-center transition-all duration-700"
                                  style={{ transitionDelay: `${idx * 100}ms`, opacity: isVisible ? 1 : 0, transform: isVisible ? 'translateY(0)' : 'translateY(12px)' }}
                                >
                                  <div className="text-xs text-gray-400 mb-1 font-medium">{stat.label}</div>
                                  <div className="text-2xl font-bold text-gray-900">
                                    <AnimatedCounter
                                      value={stat.numValue}
                                      suffix={stat.suffix ?? ''}
                                      decimals={stat.decimals}
                                      isVisible={isVisible}
                                      delay={idx * 120 + 200}
                                      duration={1500}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-gray-50 border border-gray-100 p-5">
                              <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-semibold text-gray-700">Distribution Curve</span>
                                <span className="text-xs px-2.5 py-1 bg-green-100 text-green-700 rounded-full font-semibold">Complete</span>
                              </div>
                              <div className="h-36 flex items-end gap-1.5 relative">
                                {feature.simBars?.map((height, idx) => (
                                  <div
                                    key={idx}
                                    className={`flex-1 bg-gradient-to-t ${feature.gradient} rounded-t-md transition-all duration-1000 opacity-80`}
                                    style={{ height: isVisible ? `${height}%` : '0%', transitionDelay: `${idx * 50 + 200}ms` }}
                                  ></div>
                                ))}
                              </div>
                              <div className="flex justify-between mt-2">
                                <span className="text-xs text-gray-400">Min: 18.4</span>
                                <span className="text-xs text-gray-400">Max: 51.7</span>
                              </div>
                            </div>
                            <div className="rounded-xl bg-cyan-50 border border-cyan-100 px-5 py-3 flex items-center gap-3">
                              <i className="ri-speed-up-line text-cyan-500 text-xl"></i>
                              <span className="text-xs font-semibold text-cyan-700">Scenario A lowers the upper range by 28% vs today</span>
                            </div>
                          </div>
                        )}

                        {/* === DMAIC Visual === */}
                        {feature.imageType === 'dmaic' && (
                          <div className="space-y-5">
                            {/* Phase pipeline */}
                            <div className="flex items-center gap-1.5 mb-2">
                              {feature.phases?.map((phase, idx) => (
                                <div key={idx} className="flex items-center gap-1.5 flex-1">
                                  <div
                                    className={`flex-1 h-10 rounded-xl flex items-center justify-center text-sm font-bold transition-all duration-700 ${idx <= 2 ? `bg-gradient-to-br ${feature.gradient} text-white shadow-md` : 'bg-gray-100 text-gray-400'}`}
                                    style={{ transitionDelay: `${idx * 80}ms`, opacity: isVisible ? 1 : 0, transform: isVisible ? 'scale(1)' : 'scale(0.85)' }}
                                  >
                                    {phase}
                                  </div>
                                  {idx < (feature.phases?.length ?? 0) - 1 && (
                                    <i className={`ri-arrow-right-s-line text-sm ${idx < 2 ? 'text-cyan-400' : 'text-gray-300'}`}></i>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="rounded-xl bg-cyan-50 border border-cyan-100 px-4 py-3 flex items-center gap-3">
                              <i className="ri-map-pin-2-line text-cyan-500"></i>
                              <span className="text-xs font-semibold text-cyan-700">Currently in Analyze phase — 2 of 5 phases complete</span>
                            </div>
                            <div className="space-y-3">
                              {feature.projects?.map((project, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-2xl bg-gradient-to-br from-slate-50 to-gray-50 border border-gray-100 p-5 transition-all duration-700"
                                  style={{ transitionDelay: `${idx * 150 + 400}ms`, opacity: isVisible ? 1 : 0, transform: isVisible ? 'translateX(0)' : 'translateX(16px)' }}
                                >
                                  <div className="flex items-center justify-between mb-3">
                                    <span className="text-sm font-semibold text-gray-900">{project.title}</span>
                                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${project.progress === 100 ? 'bg-green-100 text-green-700' : 'bg-cyan-100 text-cyan-700'}`}>{project.status}</span>
                                  </div>
                                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full ${project.color} rounded-full transition-all duration-1200`}
                                      style={{ width: isVisible ? `${project.progress}%` : '0%', transitionDelay: `${idx * 200 + 600}ms` }}
                                    ></div>
                                  </div>
                                  <div className="flex justify-between mt-1.5">
                                    <span className="text-xs text-gray-400">{project.progress}% complete</span>
                                    <span className="text-xs text-gray-400">Phase {Math.round(project.progress / 20)} of 5</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            );
          })}
        </div>

      </div>
    </section>
  );
}
