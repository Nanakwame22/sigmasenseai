import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import AnimatedCounter from '../../../components/common/AnimatedCounter';
import BackgroundVideo from './BackgroundVideo';

export default function Testimonials() {
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setIsVisible(true);
      },
      { threshold: 0.15 }
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    // Counters must never stay at zero: reduced motion shows final values now, others after a safety delay.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setIsVisible(true);
    const safety = window.setTimeout(() => setIsVisible(true), 4000);
    return () => { observer.disconnect(); window.clearTimeout(safety); };
  }, []);

  const stats = [
    { numValue: 5000, prefix: '',  suffix: '+',  decimals: 0, label: 'Active Projects' },
    { numValue: 47,   prefix: '',  suffix: '%',  decimals: 0, label: 'Avg. Improvement' },
    { numValue: 2.4,  prefix: '$', suffix: 'B+', decimals: 1, label: 'Total Savings' },
    { numValue: 98,   prefix: '',  suffix: '%',  decimals: 0, label: 'Customer Satisfaction' },
  ];

  return (
    <section
      id="testimonials"
      ref={sectionRef}
      className="relative isolate overflow-hidden bg-[#061016] py-28 lg:py-36"
    >
      {/* ── Video background ── */}
      <BackgroundVideo
        src="https://storage.readdy-site.link/project_files/4a603193-9173-4b25-a6df-3423147d42af/8b93621c-0d06-44c3-953e-35c286870545_202603270937.mp4?v=7d8724f665454c9f0ca7152992ae9631"
      />

      {/* ── Cinematic overlay stack ── */}
      {/* Deep base */}
      <div className="absolute inset-0 bg-black/65" />
      {/* Top-to-bottom fade so it connects to surrounding sections */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/60" />
      {/* Brand tint */}
      <div className="absolute inset-0 bg-gradient-to-tr from-cyan-950/50 via-transparent to-emerald-950/30" />

      {/* ── Content ── */}
      <div className="relative z-10 w-full px-6 lg:px-12 max-w-5xl mx-auto">

        {/* Label */}
        <div
          className="flex justify-center mb-10"
          data-reveal
        >
          <span className="pm-eyebrow pm-eyebrow--dark">Customer success</span>
        </div>

        {/* Glass testimonial card */}
        <div
          className="relative rounded-3xl overflow-hidden"
          data-reveal
        >
          {/* Card glass bg */}
          <div className="absolute inset-0 bg-[#0A1A21]/55 backdrop-blur-xl border border-white/12 rounded-3xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" />

          <div className="relative p-8 sm:p-12 lg:p-16">
            {/* Quote icon */}
            <div className="flex justify-center mb-8">
              <div className="w-14 h-14 flex items-center justify-center rounded-2xl bg-cyan-400/10 border border-cyan-300/25">
                <i aria-hidden="true" className="ri-double-quotes-l text-2xl text-cyan-200" />
              </div>
            </div>

            {/* Quote */}
            <blockquote className="text-center mb-10">
              <p className="text-2xl lg:text-[2rem] font-normal text-white leading-snug tracking-[-0.015em] text-balance">
                "SigmaSense is a valuable analytics partner that helps our teams make more informed decisions for process optimization and quality improvement."
              </p>
            </blockquote>

            {/* Divider */}
            <div className="flex items-center justify-center gap-4 mb-8">
              <div className="flex-1 h-px bg-white/15 max-w-[120px]" />
              <div className="w-1.5 h-1.5 rounded-full bg-cyan-300/70" />
              <div className="flex-1 h-px bg-white/15 max-w-[120px]" />
            </div>

            {/* Author */}
            <div className="flex flex-col items-center gap-2 mb-10">
              <div className="w-10 h-10 flex items-center justify-center rounded-full bg-cyan-400/15 border border-cyan-300/30">
                <i aria-hidden="true" className="ri-user-line text-cyan-200 text-base" />
              </div>
              <p className="text-white font-semibold text-base">Sarah Chen</p>
              <p className="text-white/65 text-sm">VP of Operations · Boeing Manufacturing</p>
            </div>

            {/* Star rating */}
            <div className="flex justify-center gap-1 mb-10" role="img" aria-label="Rated 5 out of 5">
              {[1,2,3,4,5].map(i => (
                <i key={i} aria-hidden="true" className="ri-star-fill text-amber-300 text-lg" />
              ))}
            </div>

            {/* CTA */}
            <div className="flex justify-center">
              <Link to="/case-studies" className="group pm-btn pm-btn--ghost-dark">
                Read case studies
                <i aria-hidden="true" className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div
          className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
          data-reveal
        >
          {stats.map((stat, idx) => (
            <div
              key={idx}
              className="relative rounded-2xl overflow-hidden text-center py-7 px-4"
            >
              {/* Tile glass */}
              <div className="absolute inset-0 bg-[#0A1A21]/50 backdrop-blur-md border border-white/10 rounded-2xl" />
              <div className="relative">
                <div className="text-3xl lg:text-4xl font-semibold tracking-[-0.02em] text-white mb-1 tabular-nums">
                  <AnimatedCounter
                    value={stat.numValue}
                    prefix={stat.prefix}
                    suffix={stat.suffix}
                    decimals={stat.decimals}
                    isVisible={isVisible}
                    delay={idx * 150 + 300}
                    duration={1800}
                  />
                </div>
                <div className="text-sm text-white/65">{stat.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
