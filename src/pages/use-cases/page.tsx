import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import { useScrollToHash } from '../../hooks/useScrollToHash';
import TrendSketch from './TrendSketch';
import { ALSO_USED_FOR, SCENARIOS, type Scenario } from './scenarios';

const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://www.sigmasenseai.com';

const DESCRIPTION =
  'Follow real-world problems through SigmaSenseAI, from the first early warning to a fix that lasts: hospital readmissions, emergency department waits, manufacturing defects and supply chain delivery.';

const jsonLd = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Use cases | SigmaSenseAI',
    url: `${SITE_URL}/use-cases`,
    description: DESCRIPTION,
    isPartOf: { '@type': 'WebSite', name: 'SigmaSenseAI', url: SITE_URL },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Use Cases', item: `${SITE_URL}/use-cases` },
      ],
    },
  },
  {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'SigmaSenseAI example scenarios',
    numberOfItems: SCENARIOS.length,
    itemListElement: SCENARIOS.map((s, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: `${s.industry}: ${s.title}`,
      description: s.problem,
      url: `${SITE_URL}/use-cases#${s.id}`,
    })),
  },
];

const LOOP = [
  { icon: 'ri-radar-line', title: 'Notice early', text: 'Agents check your metrics every hour and flag trouble before a limit is crossed.' },
  { icon: 'ri-search-eye-line', title: 'Find the cause', text: 'Charts, root cause tools and plain-English questions show why it is happening.' },
  { icon: 'ri-flow-chart', title: 'Fix it', text: 'Run the change as a DMAIC project or a quick Kaizen, with owners and due dates.' },
  { icon: 'ri-shield-check-line', title: 'Make it stick', text: 'A control plan and months of watching make sure the gain holds.' },
];

function AgentNotice({ notice }: { notice: Scenario['notice'] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_12px_32px_-16px_rgba(11,31,41,0.25)]" aria-label="Example of an agent notice">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-slate-500">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-cyan-50 text-cyan-700">
          <i aria-hidden="true" className="ri-robot-2-line text-sm" />
        </span>
        {notice.agent} agent
        <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
          Waiting for approval
        </span>
      </div>
      <p className="mt-3 text-[15px] font-semibold leading-snug text-slate-900">{notice.title}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{notice.suggestion}</p>
      <div aria-hidden="true" className="mt-3 flex gap-2">
        <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-semibold text-white">Approve</span>
        <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-semibold text-slate-600">Dismiss</span>
      </div>
    </div>
  );
}

function ScenarioSection({ scenario, index, onBookDemo }: { scenario: Scenario; index: number; onBookDemo: () => void }) {
  const headingId = `${scenario.id}-title`;
  return (
    <section id={scenario.id} aria-labelledby={headingId} className={`scroll-mt-24 pm-section ${index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
      <div className="pm-container grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        {/* The problem */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="inline-flex items-center gap-2 text-[13px] font-semibold text-cyan-700">
            <i aria-hidden="true" className={`${scenario.icon} text-base`} />
            {scenario.industry}
          </p>
          <h2 id={headingId} className="mt-3 text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-slate-900 text-balance sm:text-4xl">
            {scenario.title}
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-slate-600">{scenario.problem}</p>

          <figure className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
            <figcaption className="mb-3 flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">{scenario.metric.name}</span>
              <span className="text-xs text-slate-500">{scenario.metric.period}</span>
            </figcaption>
            <TrendSketch metric={scenario.metric} />
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-cyan-600" />Readings</span>
              {scenario.metric.projected && (
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t-2 border-dashed border-cyan-600" />If nothing changes</span>
              )}
            </p>
          </figure>
          <p className="mt-3 text-xs text-slate-500">Example scenario. The organisation and figures are illustrations.</p>
        </div>

        {/* What happens in SigmaSense */}
        <div>
          <ol className="relative space-y-6">
            {scenario.steps.map((step, i) => (
              <li key={step.title} className="relative rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
                <div className="flex items-start gap-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-semibold text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-slate-900">
                      <span className="sr-only">Step {i + 1}: </span>{step.title}
                    </h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{step.text}</p>

                    {i === 0 && (
                      <div className="mt-5 max-w-md">
                        <AgentNotice notice={scenario.notice} />
                      </div>
                    )}

                    <div className="mt-4">
                      <p className="sr-only">Where in SigmaSense:</p>
                      <ul className="flex flex-wrap gap-2">
                        {step.where.map((w) => (
                          <li key={w} className="rounded-full bg-slate-100 px-3 py-1 text-[12.5px] font-medium text-slate-700">{w}</li>
                        ))}
                      </ul>
                    </div>

                    <details className="group mt-4">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-sm font-semibold text-cyan-700 hover:text-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 [&::-webkit-details-marker]:hidden">
                        More detail
                        <i aria-hidden="true" className="ri-arrow-down-s-line text-base transition-transform group-open:rotate-180" />
                      </summary>
                      <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">{step.detail}</p>
                    </details>
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/product-tour"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-6 py-3 text-[15px] font-semibold text-white transition hover:bg-slate-800"
            >
              See it in the product tour
              <i aria-hidden="true" className="ri-arrow-right-line" />
            </Link>
            <button
              type="button"
              onClick={onBookDemo}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-[15px] font-semibold text-slate-900 transition hover:border-slate-400"
            >
              <i aria-hidden="true" className="ri-calendar-event-line text-cyan-700" />
              Book a demo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function UseCasesPage() {
  useScrollToHash();
  const [demoOpen, setDemoOpen] = useState(false);
  const openDemo = () => setDemoOpen(true);

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title="Use cases: from early warning to lasting fix | SigmaSenseAI"
        description={DESCRIPTION}
        keywords="hospital readmissions reduction, emergency department wait times, manufacturing defect reduction, supply chain on-time delivery, DMAIC, process improvement software"
        canonicalPath="/use-cases"
        jsonLd={jsonLd}
      />
      <Navigation />

      <main>
        {/* Opening */}
        <section className="relative isolate overflow-hidden bg-ink-950 pt-32 pb-20 sm:pt-40 sm:pb-24">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-teal-500/20 blur-[130px] animate-aurora" />
            <div className="absolute inset-0 bg-grid-dark mask-fade-b opacity-60" />
          </div>
          <div className="pm-container">
            <div className="max-w-3xl">
              <p className="text-[13px] font-semibold text-teal-300/90">Use cases</p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.04] tracking-[-0.03em] text-white text-balance sm:text-6xl">
                Follow one problem from first warning to{' '}
                <span className="font-serif font-normal italic text-gradient-premium">lasting fix.</span>
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/65">
                Four example scenarios show how SigmaSense works day to day: it notices the problem early, helps you find the cause, runs the fix, and checks that the fix holds.
              </p>
            </div>

            <nav aria-label="Scenarios" className="mt-12">
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {SCENARIOS.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="group flex h-full flex-col rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-teal-300/40 hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300"
                    >
                      <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-teal-300">
                        <i aria-hidden="true" className={s.icon} />
                        {s.industry}
                      </span>
                      <span className="mt-2 text-[15px] font-medium leading-snug text-white">{s.title}</span>
                      <span className="mt-auto pt-4 text-[13px] text-white/50 transition group-hover:text-white/80">
                        Read the scenario <i aria-hidden="true" className="ri-arrow-down-line" />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </section>

        {/* How every scenario runs */}
        <section aria-labelledby="loop-title" className="border-b border-slate-200 bg-slate-50 py-14 sm:py-16">
          <div className="pm-container">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="loop-title" className="text-2xl font-semibold tracking-[-0.02em] text-slate-900">Every scenario runs the same way</h2>
              <p className="text-[15px] text-slate-600">Agents suggest. People decide: nothing changes until someone approves it.</p>
            </div>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {LOOP.map((step, i) => (
                <li key={step.title} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                      <i aria-hidden="true" className={`${step.icon} text-lg`} />
                    </span>
                    <h3 className="font-semibold text-slate-900"><span className="sr-only">Step {i + 1}: </span>{step.title}</h3>
                  </div>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {SCENARIOS.map((s, i) => (
          <ScenarioSection key={s.id} scenario={s} index={i} onBookDemo={openDemo} />
        ))}

        {/* Other industries */}
        <section aria-labelledby="also-title" className="border-t border-slate-200 bg-white pm-section">
          <div className="pm-container">
            <h2 id="also-title" className="text-2xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-3xl">Also used for</h2>
            <p className="mt-2 max-w-2xl text-[15px] text-slate-600">The same steps work for any process you can measure.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {ALSO_USED_FOR.map((item) => (
                <div key={item.id} id={item.id} className="scroll-mt-24 rounded-2xl border border-slate-200 p-6">
                  <h3 className="inline-flex items-center gap-2 font-semibold text-slate-900">
                    <i aria-hidden="true" className={`${item.icon} text-lg text-cyan-700`} />
                    {item.industry}
                  </h3>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Next step */}
        <section className="bg-white px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative isolate mx-auto max-w-[1240px] overflow-hidden rounded-[32px] bg-ink-950 px-6 py-16 text-center sm:px-12 lg:py-20">
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
              <div className="absolute -top-32 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-teal-500/20 blur-[130px]" />
            </div>
            <h2 className="mx-auto max-w-2xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-white text-balance sm:text-5xl">
              Try it on your own numbers.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-white/60">
              Upload a spreadsheet or connect a system, and see the same steps on your own data.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/auth/signup"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-[15px] font-semibold text-ink-950 transition hover:bg-slate-100"
              >
                Start free trial
                <i aria-hidden="true" className="ri-arrow-right-line" />
              </Link>
              <button
                type="button"
                onClick={openDemo}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-8 py-4 text-[15px] font-semibold text-white transition hover:bg-white/[0.08]"
              >
                <i aria-hidden="true" className="ri-calendar-event-line text-teal-300" />
                Book a demo
              </button>
            </div>
            <p className="mt-6 text-[13px] text-white/40">14-day free trial · No credit card · Cancel anytime</p>
          </div>
        </section>
      </main>

      <Footer />
      <BookDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
