import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

export default function Pricing() {
  const [isAnnual, setIsAnnual] = useState(true);
  const [isVisible, setIsVisible] = useState(false);
  const [hoveredPlan, setHoveredPlan] = useState<number | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);

  const plans = [
    {
      name: 'Starter',
      description: 'Perfect for small teams getting started',
      monthlyPrice: 299,
      annualPrice: 249,
      gradient: 'from-orange-400 to-orange-500',
      features: [
        { text: 'Up to 5 team members', included: true },
        { text: '10 active projects', included: true },
        { text: 'Basic analytics & reporting', included: true },
        { text: 'Email support', included: true },
        { text: 'Data integration (CSV)', included: true },
        { text: 'Advanced AI analysis', included: false },
        { text: 'Custom workflows', included: false },
        { text: 'API access', included: false }
      ],
      cta: 'Start Free Trial',
      popular: false
    },
    {
      name: 'Professional',
      description: 'For growing teams with advanced needs',
      monthlyPrice: 799,
      annualPrice: 665,
      gradient: 'from-orange-400 to-orange-500',
      features: [
        { text: 'Up to 25 team members', included: true },
        { text: 'Unlimited projects', included: true },
        { text: 'Advanced analytics & AI', included: true },
        { text: 'Priority support (24/7)', included: true },
        { text: 'All data integrations', included: true },
        { text: 'Custom workflows', included: true },
        { text: 'API access', included: true },
        { text: 'Dedicated account manager', included: false }
      ],
      cta: 'Start Free Trial',
      popular: true
    },
    {
      name: 'Enterprise',
      description: 'For large organizations at scale',
      monthlyPrice: null,
      annualPrice: null,
      gradient: 'from-orange-400 to-orange-500',
      features: [
        { text: 'Unlimited team members', included: true },
        { text: 'Unlimited projects', included: true },
        { text: 'Enterprise AI & analytics', included: true },
        { text: 'Dedicated support team', included: true },
        { text: 'Custom integrations', included: true },
        { text: 'White-label options', included: true },
        { text: 'SLA guarantees', included: true },
        { text: 'On-premise deployment', included: true }
      ],
      cta: 'Contact Sales',
      popular: false
    }
  ];

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setIsVisible(true);
        }
      },
      { threshold: 0.2 }
    );

    if (sectionRef.current) {
      observer.observe(sectionRef.current);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <section id="pricing" ref={sectionRef} className="relative overflow-hidden bg-white py-28">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(45,212,191,0.10),transparent)]" />
      <div className="relative mx-auto max-w-7xl px-6 lg:px-12">
        <div className="mx-auto mb-14 max-w-3xl text-center">
          <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.22em] text-teal-600">Pricing</p>
          <h2 className="font-display text-4xl font-semibold tracking-[-0.03em] text-ink-950 text-balance lg:text-[56px] lg:leading-[1.05]">
            Priced for outcomes,{' '}
            <span className="font-serif font-normal italic text-teal-600">not seats.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-500">
            Every plan includes a 14-day free trial with full access. No credit card required.
          </p>
        </div>

        <div className="mb-12 flex justify-center">
          <div className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-1">
            {[{ v: false, l: 'Monthly' }, { v: true, l: 'Annual' }].map((o) => (
              <button
                key={o.l}
                onClick={() => setIsAnnual(o.v)}
                className={`flex items-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                  isAnnual === o.v ? 'bg-white text-ink-950 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-ink-950'
                }`}
              >
                {o.l}
                {o.v && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700">−17%</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto grid max-w-6xl items-stretch gap-5 lg:grid-cols-3">
          {plans.map((plan, index) => {
            const dark = plan.popular;
            return (
              <div
                key={index}
                className={`relative transition-all duration-700 ${isVisible ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0'}`}
                style={{ transitionDelay: `${index * 110}ms` }}
                onMouseEnter={() => setHoveredPlan(index)}
                onMouseLeave={() => setHoveredPlan(null)}
              >
                {dark && <div aria-hidden className="absolute -inset-3 rounded-[34px] bg-gradient-to-b from-teal-400/30 to-sky-400/10 blur-2xl" />}
                <div
                  className={`relative flex h-full flex-col rounded-[28px] p-8 transition-all duration-300 ${
                    dark
                      ? 'shine-border bg-ink-950 text-white shadow-[0_30px_80px_-24px_rgba(5,7,11,0.7)]'
                      : `border bg-white ${hoveredPlan === index ? 'border-slate-300 shadow-xl -translate-y-1' : 'border-slate-200 shadow-sm'}`
                  }`}
                >
                  <div className="mb-6 flex items-center justify-between">
                    <h3 className={`font-display text-lg font-semibold ${dark ? 'text-white' : 'text-ink-950'}`}>{plan.name}</h3>
                    {dark && (
                      <span className="rounded-full bg-gradient-to-r from-teal-300 to-sky-300 px-3 py-1 text-[11px] font-semibold text-ink-950">
                        Most popular
                      </span>
                    )}
                  </div>
                  <p className={`text-sm ${dark ? 'text-white/55' : 'text-slate-500'}`}>{plan.description}</p>

                  <div className="my-8">
                    {plan.monthlyPrice ? (
                      <>
                        <div className="flex items-baseline gap-1.5">
                          <span className={`font-display text-5xl font-semibold tracking-tight tabular-nums ${dark ? 'text-white' : 'text-ink-950'}`}>
                            ${isAnnual ? plan.annualPrice : plan.monthlyPrice}
                          </span>
                          <span className={dark ? 'text-white/50' : 'text-slate-500'}>/month</span>
                        </div>
                        <div className={`mt-1.5 h-5 text-sm ${dark ? 'text-white/40' : 'text-slate-400'}`}>
                          {isAnnual ? `$${(plan.annualPrice! * 12).toLocaleString()} billed annually` : 'Billed monthly'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-display text-5xl font-semibold tracking-tight text-ink-950">Custom</div>
                        <div className="mt-1.5 h-5 text-sm text-slate-400">Volume &amp; multi-site pricing</div>
                      </>
                    )}
                  </div>

                  {plan.monthlyPrice ? (
                    <Link
                      to="/auth/signup"
                      className={`mb-8 block w-full rounded-full px-6 py-3 text-center text-sm font-semibold transition-all whitespace-nowrap ${
                        dark
                          ? 'bg-white text-ink-950 shadow-[0_10px_30px_-8px_rgba(94,234,212,0.6)] hover:shadow-[0_14px_40px_-8px_rgba(94,234,212,0.8)]'
                          : 'bg-ink-950 text-white hover:bg-ink-800'
                      }`}
                    >
                      {plan.cta}
                    </Link>
                  ) : (
                    <a
                      href="mailto:sales@sigmasense.ai"
                      className="mb-8 block w-full rounded-full border border-slate-300 px-6 py-3 text-center text-sm font-semibold text-ink-950 transition-all hover:border-ink-950 whitespace-nowrap"
                    >
                      {plan.cta}
                    </a>
                  )}

                  <div className={`mb-5 h-px ${dark ? 'bg-white/10' : 'bg-slate-100'}`} />
                  <ul className="flex-1 space-y-3.5">
                    {plan.features.map((feature, idx) => (
                      <li key={idx} className="flex items-start gap-3">
                        <i
                          className={`mt-0.5 text-base ${
                            feature.included
                              ? dark ? 'ri-check-line text-teal-300' : 'ri-check-line text-teal-600'
                              : dark ? 'ri-subtract-line text-white/25' : 'ri-subtract-line text-slate-300'
                          }`}
                        />
                        <span
                          className={`text-sm ${
                            feature.included ? (dark ? 'text-white/85' : 'text-slate-700') : dark ? 'text-white/30' : 'text-slate-400'
                          }`}
                        >
                          {feature.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>

        <div
          className={`mt-16 flex flex-wrap justify-center gap-x-10 gap-y-4 transition-all duration-1000 ${
            isVisible ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
          }`}
          style={{ transitionDelay: '400ms' }}
        >
          {[
            { icon: 'ri-shield-check-line', text: 'Enterprise-grade security' },
            { icon: 'ri-refresh-line', text: 'Cancel anytime' },
            { icon: 'ri-customer-service-2-line', text: '24/7 support included' },
            { icon: 'ri-money-dollar-circle-line', text: '30-day money back' },
          ].map((item) => (
            <div key={item.text} className="flex items-center gap-2 text-sm text-slate-500">
              <i className={`${item.icon} text-base text-teal-600`} />
              {item.text}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
