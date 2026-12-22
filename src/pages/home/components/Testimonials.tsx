import { Link } from 'react-router-dom';
import BackgroundVideo from './BackgroundVideo';

// No customer quotes or result totals are shown until they are real and
// approved by the organizations involved.
export default function Testimonials() {
  return (
    <section
      id="testimonials"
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
          <span className="pm-eyebrow pm-eyebrow--dark">Early access</span>
        </div>

        {/* Glass testimonial card */}
        <div
          className="relative rounded-3xl overflow-hidden"
          data-reveal
        >
          {/* Card glass bg */}
          <div className="absolute inset-0 bg-[#0A1A21]/55 backdrop-blur-xl border border-white/12 rounded-3xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" />

          <div className="relative p-8 sm:p-12 lg:p-16">
            <h2 className="text-center text-2xl lg:text-[2rem] font-semibold text-white leading-snug tracking-[-0.015em] text-balance mb-5">
              We are onboarding our first customers
            </h2>
            <p className="text-center text-white/70 text-lg leading-relaxed max-w-2xl mx-auto mb-10">
              Customer stories and results will appear here once they are measured and approved by the
              organizations involved. Until then, the best proof is your own data.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link to="/signup" className="pm-btn pm-btn--light">
                Start free trial
              </Link>
              <a href="#contact" className="group pm-btn pm-btn--ghost-dark">
                Book a walkthrough
                <i aria-hidden="true" className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
              </a>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}
