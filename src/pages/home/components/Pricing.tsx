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
    <section id="pricing" ref={sectionRef} className="site-section" aria-labelledby="pricing-title">
      <div className="wrap">
        <div className="pricing-head">
          <div>
            <h2 id="pricing-title" className="site-h2">Plans for every team size.</h2>
            <p className="site-lead">Every plan starts with a 14-day free trial with full access. No credit card required.</p>
          </div>
          <fieldset className="pricing-toggle">
            <legend className="sr-only">Billing period</legend>
            <div className="seg">
              <button type="button" aria-pressed={!isAnnual} onClick={() => setIsAnnual(false)}>Monthly</button>
              <button type="button" aria-pressed={isAnnual} onClick={() => setIsAnnual(true)}>Annual, save 17%</button>
            </div>
          </fieldset>
        </div>

        <div className="pricing-grid">
          {plans.map((plan, index) => (
            <article
              key={plan.name}
              className={`pricing-plan${plan.popular ? ' is-featured' : ''}`}
              onMouseEnter={() => setHoveredPlan(index)}
              onMouseLeave={() => setHoveredPlan(null)}
              data-hovered={hoveredPlan === index || undefined}
              data-visible={isVisible || undefined}
            >
              <h3 className="pricing-name">{plan.name}</h3>
              <p className="pricing-desc">{plan.description}</p>
              <p className="pricing-price">
                {plan.monthlyPrice ? (
                  <>
                    <span className="num pricing-amount">${isAnnual ? plan.annualPrice : plan.monthlyPrice}</span>
                    <span className="pricing-per">per month</span>
                    <span className="pricing-terms num">
                      {isAnnual ? `$${(plan.annualPrice! * 12).toLocaleString()} billed yearly` : 'Billed monthly'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="pricing-amount">Custom</span>
                    <span className="pricing-terms">Volume and multi-site pricing</span>
                  </>
                )}
              </p>
              {plan.monthlyPrice ? (
                <Link to="/auth/signup" className={`ts-button pricing-cta${plan.popular ? '' : ' ts-button--ink'}`}>
                  {plan.cta}
                </Link>
              ) : (
                <a href="mailto:sales@sigmasense.ai" className="ts-button ts-button--paper pricing-cta pricing-cta--outline">
                  {plan.cta}
                </a>
              )}
              <ul className="pricing-features">
                {plan.features.map(feature => (
                  <li key={feature.text} className={feature.included ? undefined : 'is-off'}>
                    <span className="sr-only">{feature.included ? 'Included: ' : 'Not included: '}</span>
                    {feature.text}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <p className="pricing-foot">
          Cancel anytime. 30-day money-back guarantee. Support is included on every plan.
        </p>
      </div>
    </section>
  );
}
