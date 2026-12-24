import { useState, useEffect, useRef } from 'react';

export default function HowItWorks() {
  const [activeStep, setActiveStep] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);

  const steps = [
    {
      number: '01',
      title: 'Connect Your Data',
      description: 'Upload a CSV, or connect an EHR, lab or other clinical system through our REST API, HL7 v2 or FHIR.',
      icon: 'ri-database-2-line',
      gradient: 'from-teal-500 to-cyan-600',
      features: ['CSV and API', 'HL7 v2 and FHIR', 'Encrypted in transit']
    },
    {
      number: '02',
      title: 'AI Analyzes Patterns',
      description: 'Statistical checks flag unusual readings and shifts. The AI assistant then investigates each alert, reading its history and related metrics, and suggests likely causes for your team to confirm.',
      icon: 'ri-brain-line',
      gradient: 'from-cyan-500 to-teal-600',
      features: ['Anomaly alerts', 'AI investigations', 'Trend forecasts']
    },
    {
      number: '03',
      title: 'Get Recommendations',
      description: 'Receive prioritized improvement suggestions with forecast impact and the steps to put them in place.',
      icon: 'ri-lightbulb-line',
      gradient: 'from-teal-500 to-emerald-600',
      features: ['Impact scoring', 'Action plans', 'Forecast impact']
    },
    {
      number: '04',
      title: 'Track & Optimize',
      description: 'Monitor implementation progress, measure results, and continuously refine processes with automated control charts.',
      icon: 'ri-line-chart-line',
      gradient: 'from-emerald-500 to-teal-700',
      features: ['Live dashboards', 'Control charts', 'Performance tracking']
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

  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isVisible && !paused && !reduce) {
      const interval = setInterval(() => {
        setActiveStep((prev) => (prev + 1) % steps.length);
      }, 4000);
      return () => clearInterval(interval);
    }
  }, [isVisible, paused, steps.length]);

  return (
    <section id="how-it-works" ref={sectionRef} className="relative pm-section bg-white overflow-hidden">
      <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-24 right-[-10%] w-[520px] h-[520px] bg-cyan-100/40 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-[-10%] w-[520px] h-[520px] bg-emerald-100/30 rounded-full blur-3xl"></div>
      </div>

      <div className="relative max-w-7xl mx-auto px-6 lg:px-12">
        <div className="text-center mb-16 max-w-3xl mx-auto">
          {/* Section Header */}
          <div className="pm-eyebrow mb-6">
            <span>How it works</span>
          </div>
          
          <h2 className="pm-h2 mb-6">
            From data to insights
            <span className="block mt-1 pm-accent text-cyan-700">
              in four steps
            </span>
          </h2>
          <p className="pm-lead max-w-2xl mx-auto">
            Our AI-powered platform guides you through the entire improvement journey
          </p>
        </div>

        {/* Steps Grid */}
        <div className="grid lg:grid-cols-4 gap-8 mb-16">
          {steps.map((step, index) => (
            <div
              key={index}
              className="relative cursor-pointer rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-500"
              data-reveal
              style={{ ['--i' as string]: index }}
              role="button"
              tabIndex={0}
              aria-pressed={activeStep === index}
              aria-label={`Step ${index + 1}: ${step.title}`}
              onClick={() => { setActiveStep(index); setPaused(true); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveStep(index); setPaused(true); } }}
              onMouseEnter={() => setPaused(true)}
              onFocus={() => setPaused(true)}
            >
              {/* Connection Line */}
              {index < steps.length - 1 && (
                <div className="hidden lg:block absolute top-16 left-full w-full h-1 -ml-4">
                  <div className="relative w-full h-full">
                    <div className="absolute inset-0 bg-gray-200 rounded-full"></div>
                    <div 
                      className={`absolute inset-0 bg-gradient-to-r ${step.gradient} rounded-full transition-all duration-1000`}
                      style={{ 
                        width: activeStep > index ? '100%' : '0%',
                        transitionDelay: `${index * 200}ms`
                      }}
                    ></div>
                  </div>
                </div>
              )}

              <div 
                className={`relative bg-white rounded-2xl p-8 border transition-[box-shadow,border-color,transform] duration-300 ${
                  activeStep === index 
                    ? 'border-cyan-300 shadow-[0_24px_48px_-20px_rgba(8,145,178,0.35)] -translate-y-1'
                    : 'border-slate-200 shadow-[0_12px_32px_-16px_rgba(15,42,54,0.14)] hover:border-slate-300'
                }`}
              >
                {/* Active Gradient Border */}
                {activeStep === index && (
                  <div className={`absolute inset-0 bg-gradient-to-br ${step.gradient} rounded-2xl -z-10`}></div>
                )}

                {/* Step Number */}
                <div className={`inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br ${step.gradient} mb-6 shadow-lg`}>
                  <i className={`${step.icon} text-3xl text-white`}></i>
                </div>

                <div className={`text-sm font-bold mb-3 bg-gradient-to-r ${step.gradient} bg-clip-text text-transparent`}>
                  STEP {step.number}
                </div>

                <h3 className="text-2xl font-semibold tracking-[-0.01em] text-[#0B1F29] mb-3">{step.title}</h3>
                <p className="text-[15px] text-slate-600 leading-relaxed mb-6">{step.description}</p>

                {/* Features List */}
                <div className="space-y-2">
                  {step.features.map((feature, idx) => (
                    <div key={idx} className="flex items-center space-x-2">
                      <div className={`w-1.5 h-1.5 rounded-full bg-gradient-to-r ${step.gradient}`}></div>
                      <span className="text-sm text-slate-700">{feature}</span>
                    </div>
                  ))}
                </div>

                {/* Active Indicator */}
                {activeStep === index && (
                  <div className="absolute -bottom-3 left-1/2 transform -translate-x-1/2">
                    <div className={`w-3 h-3 rounded-full bg-gradient-to-br ${step.gradient} ring-4 ring-white`}></div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Progress Indicators */}
        <div className="flex justify-center space-x-3">
          {steps.map((step, index) => (
            <button
              key={index}
              type="button"
              onClick={() => { setActiveStep(index); setPaused(true); }}
              aria-label={`Show step ${index + 1}: ${step.title}`}
              aria-current={activeStep === index ? 'step' : undefined}
              className="group h-11 px-1 flex items-center cursor-pointer"
            >
              <span className={`block h-2 rounded-full transition-all duration-300 ${
                activeStep === index ? `bg-gradient-to-r ${step.gradient} w-12` : 'bg-slate-300 w-2 group-hover:bg-slate-400'
              }`} />
            </button>
          ))}
        </div>

        {/* CTA Section */}
        <div 
          className="mt-16 text-center"
          data-reveal
        >
          <div className="inline-flex flex-col items-center space-y-6 bg-[#0A1419] rounded-3xl px-8 sm:px-12 py-10 shadow-[0_30px_60px_-30px_rgba(8,145,178,0.5)] ring-1 ring-white/10">
            <div className="flex items-center space-x-3">
              <i aria-hidden="true" className="ri-time-line text-cyan-300 text-2xl"></i>
              <span className="text-white text-lg font-semibold">Get started in under 5 minutes</span>
            </div>
            <a
              href="/auth/signup"
              className="group pm-btn pm-btn--light"
            >
              <span>Start Your Free Trial</span>
              <i aria-hidden="true" className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5"></i>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
