import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

const KPIS = [
  { label: 'Defect rate', target: 2.3, unit: '%', change: '−12%', good: true, icon: 'ri-bug-line' },
  { label: 'Cycle time', target: 4.2, unit: 'h', change: '−8%', good: true, icon: 'ri-time-line' },
  { label: 'First-pass yield', target: 97.8, unit: '%', change: '+5%', good: true, icon: 'ri-seedling-line' },
  { label: 'OEE', target: 89.5, unit: '%', change: '+3%', good: true, icon: 'ri-speed-up-line' },
];

const TREND = [35, 42, 38, 55, 50, 62, 58, 70, 65, 78, 74, 85, 80, 92, 88, 96];

const SIGNALS = [
  { label: 'Root cause isolated · Line 3 staffing', tag: 'AI', tone: 'text-teal-300 bg-teal-400/10 ring-teal-400/20' },
  { label: 'DMAIC · ED throughput at 94%', tag: 'Progress', tone: 'text-sky-300 bg-sky-400/10 ring-sky-400/20' },
  { label: 'Variance spike forecast in ~4h', tag: 'Alert', tone: 'text-amber-300 bg-amber-400/10 ring-amber-400/20' },
];

const INDUSTRIES = [
  'Health systems', 'Hospital operations', 'Clinical labs', 'Discrete manufacturing',
  'Process manufacturing', 'Supply chain & logistics', 'Pharma quality', 'Shared services',
  'Lean & CI offices', 'Revenue cycle',
];

const HERO_VIDEO_SRC =
  'https://storage.readdy-site.link/project_files/4a603193-9173-4b25-a6df-3423147d42af/603ee439-02ba-4ed3-a91e-1d6a6a0b5e3d_VID_20260327091058022.mp4?v=2ca3e3120e24d2315d5906647f075fe1';

/**
 * Background video behind the hero. Only on screens 768px and wider, never for
 * visitors who ask for reduced motion or data saving: they keep the aurora
 * background, which also shows while the video loads, so the hero is never blank.
 */
function HeroVideo() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Show the footage once it has a frame. Check the element directly as well as
  // listening, because a cached video can be ready before React attaches handlers.
  useEffect(() => {
    const v = videoRef.current;
    if (!enabled || !v) return;
    const markReady = () => setReady(true);
    if (v.readyState >= 2) markReady();
    v.addEventListener('loadeddata', markReady);
    v.addEventListener('playing', markReady);
    return () => {
      v.removeEventListener('loadeddata', markReady);
      v.removeEventListener('playing', markReady);
    };
  }, [enabled]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)');
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    const update = () => setEnabled(mq.matches && !saveData);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  if (!enabled) return null;

  return (
    <>
      <video
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`}
        src={HERO_VIDEO_SRC}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
        ref={videoRef}
        data-hero-video
      />
      {/* Keep white text readable over the footage */}
      <div className={`absolute inset-0 bg-ink-950/70 transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`} />
      <div className="absolute inset-0 bg-gradient-to-r from-ink-950/80 via-ink-950/30 to-transparent" />
    </>
  );
}

export default function Hero() {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setReady(true);
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 1800);
      setProgress(1 - Math.pow(1 - p, 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  return (
    <>
      <section className="relative isolate overflow-hidden bg-ink-950 pt-28 pb-24 lg:pt-36 lg:pb-32">
        {/* Atmosphere */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <HeroVideo />
          <div className="absolute -top-40 left-[8%] h-[560px] w-[560px] rounded-full bg-teal-500/25 blur-[140px] animate-aurora" />
          <div className="absolute top-10 right-[-6%] h-[620px] w-[620px] rounded-full bg-sky-500/20 blur-[160px] animate-aurora-slow" />
          <div className="absolute bottom-[-30%] left-[35%] h-[520px] w-[720px] rounded-full bg-emerald-500/10 blur-[160px]" />
          <div className="absolute inset-0 bg-grid-dark mask-fade-b" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink-950 to-transparent" />
        </div>

        <div className="mx-auto grid max-w-[1320px] items-center gap-16 px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-20 lg:px-10">
          {/* Copy */}
          <div className={`transition-all duration-1000 ease-out ${ready ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>
            <button
              onClick={() => scrollTo('how-it-works')}
              className="group mb-8 inline-flex items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-1.5 pr-4 text-sm text-white/70 backdrop-blur transition hover:border-white/20 hover:text-white cursor-pointer"
            >
              <span className="rounded-full bg-gradient-to-r from-teal-400 to-sky-400 px-2.5 py-0.5 text-xs font-semibold text-ink-950">New</span>
              Hourly KPI checks and daily summaries
              <i className="ri-arrow-right-s-line transition-transform group-hover:translate-x-0.5" />
            </button>

            <h1 className="font-display text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] text-white text-balance sm:text-6xl xl:text-[76px]">
              Operational excellence,
              <span className="block font-serif text-[1.08em] font-normal italic tracking-[-0.01em] text-gradient-premium">
                on autopilot.
              </span>
            </h1>

            <p className="mt-7 max-w-xl text-lg leading-relaxed text-white/60 lg:text-xl">
              SigmaSense watches every KPI, finds what is driving it and predicts where it is heading, then guides your team
              through the fix with Six Sigma rigor, without adding headcount.
            </p>

            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/auth/signup"
                className="group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold text-ink-950 shadow-[0_0_0_1px_rgba(255,255,255,0.2),0_12px_40px_-8px_rgba(94,234,212,0.55)] transition hover:shadow-[0_0_0_1px_rgba(255,255,255,0.3),0_16px_50px_-8px_rgba(94,234,212,0.75)] whitespace-nowrap"
              >
                Start free trial
                <i className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
              </Link>
              <button
                onClick={() => scrollTo('how-it-works')}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-7 py-3.5 text-[15px] font-semibold text-white/90 backdrop-blur transition hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
              >
                <i className="ri-play-circle-fill text-teal-300" />
                See how it works
              </button>
            </div>

            <dl className="mt-12 grid max-w-lg grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-8">
              {[
                { k: 'Per-org', v: 'Data isolation' },
                { k: 'PHI', v: 'Field encryption' },
                { k: '14 days', v: 'Free, no card' },
              ].map((s) => (
                <div key={s.k} className="px-4 first:pl-0">
                  <dt className="font-display text-lg font-semibold text-white">{s.k}</dt>
                  <dd className="mt-0.5 text-[13px] text-white/65">{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Product card */}
          <div className={`relative transition-all delay-200 duration-1000 ease-out ${ready ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0'}`}>
            <div aria-hidden className="absolute -inset-8 rounded-[40px] bg-gradient-to-br from-teal-400/20 via-transparent to-sky-400/20 blur-3xl" />
            <div className="glass-dark shine-border relative rounded-[28px] p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  </div>
                  <span className="text-[13px] font-medium text-white/70">Operations · Live</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/20">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  Streaming
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {KPIS.map((k) => (
                  <div key={k.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 transition hover:bg-white/[0.06]">
                    <div className="flex items-center justify-between text-white/65">
                      <span className="text-[12px]">{k.label}</span>
                      <i className={`${k.icon} text-sm`} />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="font-display text-[28px] font-semibold tabular-nums tracking-tight text-white">
                        {(k.target * progress).toFixed(1)}
                        <span className="text-lg text-white/65">{k.unit}</span>
                      </span>
                      <span className="text-[12px] font-medium text-emerald-300">{k.change}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[12px] text-white/65">Sigma level · 30 days</span>
                  <span className="font-display text-[13px] font-semibold text-teal-300">4.6σ ↑ 0.4</span>
                </div>
                <div className="flex h-16 items-end gap-[5px]">
                  {TREND.map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-[3px] bg-gradient-to-t from-teal-500/30 to-teal-300/90 transition-all duration-700 ease-out"
                      style={{ height: ready ? `${h}%` : '4%', transitionDelay: `${i * 35 + 500}ms`, opacity: i === TREND.length - 1 ? 1 : 0.55 + i * 0.025 }}
                    />
                  ))}
                </div>
              </div>

              <ul className="mt-3 space-y-2">
                {SIGNALS.map((s, i) => (
                  <li
                    key={s.label}
                    className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[13px] text-white/75 transition-all duration-500"
                    style={{ opacity: ready ? 1 : 0, transform: ready ? 'none' : 'translateY(6px)', transitionDelay: `${i * 140 + 1100}ms` }}
                  >
                    <span className="truncate">{s.label}</span>
                    <span className={`ml-3 shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${s.tone}`}>{s.tag}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Floating insight */}
            <div className="glass-dark absolute -bottom-6 -left-4 hidden items-center gap-3 rounded-2xl px-4 py-3 sm:flex lg:-left-10">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-sky-500 text-ink-950">
                <i className="ri-sparkling-2-fill" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-white">Ask Sigma</div>
                <div className="text-[12px] text-white/65">"Why did yield dip on Tuesday?"</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Industries marquee */}
      <section className="relative border-y border-white/[0.06] bg-ink-950 py-10">
        <p className="mb-6 text-center text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
          Built for operations teams in
        </p>
        <div className="mask-fade-x overflow-hidden">
          <div className="animate-marquee flex w-max items-center gap-12 hover:[animation-play-state:paused]">
            {[...INDUSTRIES, ...INDUSTRIES].map((name, i) => (
              <span key={i} className="flex items-center gap-12 whitespace-nowrap font-display text-lg font-medium tracking-tight text-white/65">
                {name}
                <span className="h-1 w-1 rounded-full bg-white/20" />
              </span>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
