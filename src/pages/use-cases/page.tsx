import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import TrendSketch from './TrendSketch';
import { CATEGORIES, SCENARIOS, type CategoryId, type Scenario } from './scenarios';

const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://www.sigmasenseai.com';

const DESCRIPTION =
  'Example scenarios showing how SigmaSenseAI takes a problem from the first early warning to a fix that lasts, across healthcare, manufacturing, supply chain, financial services, retail, technology and customer service.';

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
      description: s.summary,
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

const NAV_OFFSET = 96; // room for the sticky site navigation

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - NAV_OFFSET, behavior: reduce ? 'auto' : 'smooth' });
}

function AgentNotice({ notice }: { notice: Scenario['notice'] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_12px_32px_-16px_rgba(11,31,41,0.25)]" aria-label="Example of an agent notice">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-slate-500">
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

function ScenarioDetail({ scenario, onBookDemo }: { scenario: Scenario; onBookDemo: () => void }) {
  return (
    <div className="grid gap-8 border-t border-slate-200 p-5 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
      {/* The problem */}
      <div>
        <h4 className="text-sm font-semibold text-slate-900">The problem</h4>
        <p className="mt-2 text-[16px] leading-relaxed text-slate-600">{scenario.problem}</p>
        <figure className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
          <figcaption className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold text-slate-900">{scenario.metric.name}</span>
            <span className="shrink-0 text-xs text-slate-500">{scenario.metric.period}</span>
          </figcaption>
          <TrendSketch metric={scenario.metric} />
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-cyan-600" />Readings</span>
            {scenario.metric.projected && (
              <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-cyan-600" />If nothing changes</span>
            )}
          </p>
        </figure>
        <p className="mt-3 text-xs text-slate-500">Example scenario. The organisation and figures are illustrations.</p>
      </div>

      {/* What happens in SigmaSense */}
      <div>
        <h4 className="text-sm font-semibold text-slate-900">What happens in SigmaSense</h4>
        <ol className="mt-3 space-y-4">
          {scenario.steps.map((step, i) => (
            <li key={step.title} className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-semibold text-white" aria-hidden="true">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h5 className="font-semibold text-slate-900">
                  <span className="sr-only">Step {i + 1}: </span>{step.title}
                </h5>
                <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600">{step.text}</p>
                {i === 0 && (
                  <div className="mt-4 max-w-md">
                    <AgentNotice notice={scenario.notice} />
                  </div>
                )}
                <p className="sr-only">Where in SigmaSense:</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {step.where.map((w) => (
                    <li key={w} className="rounded-full bg-slate-100 px-3 py-1 text-[12.5px] font-medium text-slate-700">{w}</li>
                  ))}
                </ul>
                <details className="group mt-3">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-sm font-semibold text-cyan-700 hover:text-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 [&::-webkit-details-marker]:hidden">
                    More detail
                    <i aria-hidden="true" className="ri-arrow-down-s-line text-base transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">{step.detail}</p>
                </details>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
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
  );
}

function ScenarioItem({ scenario, open, onToggle, onBookDemo }: { scenario: Scenario; open: boolean; onToggle: () => void; onBookDemo: () => void }) {
  const buttonId = `${scenario.id}-button`;
  const panelId = `${scenario.id}-panel`;
  return (
    <div
      id={scenario.id}
      className={`overflow-hidden rounded-2xl border bg-white transition-shadow ${
        open ? 'border-slate-300 shadow-[0_20px_50px_-24px_rgba(11,31,41,0.35)]' : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-start gap-4 p-5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600 sm:p-6"
        >
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${open ? 'bg-slate-900 text-white' : 'bg-cyan-50 text-cyan-700'}`}>
            <i aria-hidden="true" className={`${scenario.icon} text-xl`} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-cyan-700">{scenario.industry}</span>
            <span className="mt-0.5 block text-lg font-semibold leading-snug text-slate-900 sm:text-xl">{scenario.title}</span>
            <span className="mt-1.5 block text-[14.5px] leading-relaxed text-slate-600">{scenario.summary}</span>
          </span>
          <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-slate-700">
            <span className="hidden sm:inline">{open ? 'Close' : 'Open'}</span>
            <i aria-hidden="true" className={`ri-arrow-down-s-line text-xl transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
          </span>
        </button>
      </h3>
      {open && (
        <div id={panelId} role="region" aria-labelledby={buttonId}>
          <ScenarioDetail scenario={scenario} onBookDemo={onBookDemo} />
        </div>
      )}
    </div>
  );
}

export default function UseCasesPage() {
  const location = useLocation();
  const [demoOpen, setDemoOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | CategoryId>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  // Where to scroll once the page has drawn; a new object each time so the
  // same scenario can be scrolled to twice.
  const [scrollRequest, setScrollRequest] = useState<{ id: string } | null>(null);
  const openDemo = () => setDemoOpen(true);

  // A link like /use-cases#lab-results (from the menu, footer or a shared
  // link) opens that scenario and scrolls to it.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    if (SCENARIOS.some((s) => s.id === id)) {
      setFilter('all');
      setOpenId(id);
    }
    setScrollRequest({ id });
  }, [location.hash, location.key]);

  useEffect(() => {
    if (!scrollRequest) return;
    const timer = window.setTimeout(() => scrollToId(scrollRequest.id), 80);
    return () => window.clearTimeout(timer);
  }, [scrollRequest]);

  const toggle = (id: string) => {
    const opening = openId !== id;
    setOpenId(opening ? id : null);
    // Keep the address shareable without adding a history entry per click.
    window.history.replaceState(window.history.state, '', opening ? `#${id}` : window.location.pathname + window.location.search);
    if (opening) setScrollRequest({ id });
  };

  const chooseFilter = (next: 'all' | CategoryId) => {
    setFilter(next);
    if (openId && next !== 'all' && SCENARIOS.find((s) => s.id === openId)?.category !== next) setOpenId(null);
  };

  const groups = CATEGORIES.filter((c) => filter === 'all' || c.id === filter)
    .map((c) => ({ ...c, items: SCENARIOS.filter((s) => s.category === c.id) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title="Use cases: from early warning to lasting fix | SigmaSenseAI"
        description={DESCRIPTION}
        keywords="hospital readmissions, emergency department wait times, infection prevention, manufacturing defects, unplanned downtime, inventory stockouts, loan processing time, contact centre abandoned calls, DMAIC, process improvement software"
        canonicalPath="/use-cases"
        jsonLd={jsonLd}
      />
      <Navigation />

      <main>
        {/* Opening */}
        <section className="relative isolate overflow-hidden bg-ink-950 pt-32 pb-16 sm:pt-40 sm:pb-20">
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
                {SCENARIOS.length} example scenarios across {CATEGORIES.length} industries show how SigmaSense works day to day. Pick one to open it.
              </p>
              <a
                href="#scenarios"
                onClick={(e) => { e.preventDefault(); scrollToId('scenarios'); }}
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-ink-950 transition hover:bg-slate-100"
              >
                Browse the scenarios
                <i aria-hidden="true" className="ri-arrow-down-line" />
              </a>
            </div>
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

        {/* Scenarios, grouped by industry */}
        <section id="scenarios" aria-labelledby="scenarios-title" className="pm-section bg-white">
          <div className="pm-container">
            <h2 id="scenarios-title" className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-4xl">Example scenarios</h2>
            <p className="mt-2 text-[15px] text-slate-600">Choose an industry, then open a scenario to see each step.</p>

            <div role="group" aria-label="Filter by industry" className="mt-6 flex flex-wrap gap-2">
              {[{ id: 'all' as const, label: 'All industries', count: SCENARIOS.length }, ...CATEGORIES.map((c) => ({ id: c.id, label: c.label, count: SCENARIOS.filter((s) => s.category === c.id).length }))].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => chooseFilter(f.id)}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${
                    filter === f.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {f.label}
                  <span className={`rounded-full px-1.5 text-xs ${filter === f.id ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>{f.count}</span>
                </button>
              ))}
            </div>

            <div className="mt-12 space-y-14">
              {groups.map((g) => (
                <section key={g.id} id={`group-${g.id}`} aria-labelledby={`group-${g.id}-title`}>
                  <h3 id={`group-${g.id}-title`} className="flex items-center gap-2 text-sm font-semibold text-slate-500">
                    <i aria-hidden="true" className={`${g.icon} text-base text-cyan-700`} />
                    <span className="text-slate-900">{g.label}</span>
                    <span>· {g.items.length} {g.items.length === 1 ? 'scenario' : 'scenarios'}</span>
                  </h3>
                  <div className="mt-4 space-y-3">
                    {g.items.map((s) => (
                      <ScenarioItem key={s.id} scenario={s} open={openId === s.id} onToggle={() => toggle(s.id)} onBookDemo={openDemo} />
                    ))}
                  </div>
                </section>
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
