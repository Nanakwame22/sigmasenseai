import { useState } from 'react';
import { Link } from 'react-router-dom';
import BookDemoModal from './BookDemoModal';

export default function CTA() {
  const [isBookDemoOpen, setIsBookDemoOpen] = useState(false);

  return (
    <>
      <section className="bg-white px-4 py-16 sm:px-6 lg:py-24">
        <div className="relative isolate mx-auto max-w-[1240px] overflow-hidden rounded-[36px] bg-ink-950 px-6 py-20 text-center sm:px-12 lg:py-28">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -top-32 left-1/2 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-teal-500/25 blur-[130px] animate-aurora" />
            <div className="absolute bottom-[-40%] right-[-10%] h-[420px] w-[520px] rounded-full bg-sky-500/20 blur-[130px] animate-aurora-slow" />
            <div className="absolute inset-0 bg-grid-dark mask-fade-b opacity-70" />
          </div>

          <p className="mb-5 text-[12px] font-semibold uppercase tracking-[0.22em] text-teal-300/80">Get started</p>
          <h2 className="mx-auto max-w-3xl font-display text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-white text-balance lg:text-6xl">
            Your KPIs, protected{' '}
            <span className="font-serif font-normal italic text-gradient-premium">around the clock.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/55">
            Connect your data in minutes and watch SigmaSense surface the first root cause before your next stand-up.
          </p>

          <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/auth/signup"
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-[15px] font-semibold text-ink-950 shadow-[0_12px_40px_-8px_rgba(94,234,212,0.6)] transition hover:shadow-[0_16px_50px_-8px_rgba(94,234,212,0.8)] whitespace-nowrap"
            >
              Start free trial
              <i className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
            </Link>
            <button
              onClick={() => setIsBookDemoOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-8 py-4 text-[15px] font-semibold text-white backdrop-blur transition hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
            >
              <i className="ri-calendar-event-line text-teal-300" />
              Book a demo
            </button>
          </div>
          <p className="mt-6 text-[13px] text-white/35">14-day free trial · No credit card · Cancel anytime</p>
        </div>
      </section>

      <BookDemoModal isOpen={isBookDemoOpen} onClose={() => setIsBookDemoOpen(false)} />
    </>
  );
}
