import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import { CATEGORIES, LEGACY_ANCHORS, SCENARIOS, type CategoryId, type Scenario } from './scenarios';
import { CATEGORY_TONE, LOOP, SITE_URL, ScenarioCard, ScenarioPhoto, TryItBand, scenarioPath } from './parts';

const DESCRIPTION =
  'Example scenarios showing how SigmaSenseAI takes a problem from the first early warning to a fix that lasts, across healthcare, manufacturing, supply chain, financial services, retail, technology, customer service, the public sector and utilities.';

const FEATURED = ['readmissions', 'packaging-defects', 'customer-service'];
const PAGE_SIZE = 9;
const NAV_OFFSET = 136; // site header plus the use-case bar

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
      url: `${SITE_URL}${scenarioPath(s.id)}`,
    })),
  },
];

const isCategory = (v: string | null): v is CategoryId => CATEGORIES.some((c) => c.id === v);

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - NAV_OFFSET, behavior: reduce ? 'auto' : 'smooth' });
}

const matches = (s: Scenario, q: string) =>
  [s.title, s.summary, s.industry, s.problem, s.metric.name, CATEGORIES.find((c) => c.id === s.category)?.label ?? '']
    .join(' ')
    .toLowerCase()
    .includes(q);

function FeaturedRow({ scenario, flip }: { scenario: Scenario; flip: boolean }) {
  return (
    <article className="grid items-center gap-8 md:grid-cols-2 md:gap-14">
      <Link
        to={scenarioPath(scenario.id)}
        tabIndex={-1}
        aria-hidden="true"
        className={`block overflow-hidden rounded-2xl shadow-[0_24px_60px_-28px_rgba(11,31,41,0.45)] ${flip ? 'md:order-2' : ''}`}
      >
        <span className="block aspect-[16/10]">
          <ScenarioPhoto scenario={scenario} sizes="(min-width: 768px) 560px, 100vw" className="transition-transform duration-700 hover:scale-[1.03] motion-reduce:hover:scale-100" />
        </span>
      </Link>
      <div className={flip ? 'md:order-1' : ''}>
        <span className={`inline-flex rounded-md px-2 py-1 text-[12px] font-semibold ${CATEGORY_TONE[scenario.category]}`}>{scenario.industry}</span>
        <h3 className="mt-4 text-2xl font-semibold leading-tight tracking-[-0.02em] text-slate-900 text-balance sm:text-3xl">{scenario.title}</h3>
        <p className="mt-4 text-[16.5px] leading-relaxed text-slate-600">{scenario.summary}</p>
        <Link
          to={scenarioPath(scenario.id)}
          className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan-700 underline decoration-cyan-700/30 decoration-2 underline-offset-[6px] transition hover:text-cyan-900 hover:decoration-cyan-900"
        >
          Read the scenario<span className="sr-only">: {scenario.title}</span>
          <i aria-hidden="true" className="ri-arrow-right-line" />
        </Link>
      </div>
    </article>
  );
}

export default function UseCasesPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [demoOpen, setDemoOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  const industry = params.get('industry');
  const filter: 'all' | CategoryId = isCategory(industry) ? industry : 'all';
  const q = query.trim().toLowerCase();
  const results = useMemo(
    () => SCENARIOS.filter((s) => (filter === 'all' || s.category === filter) && (!q || matches(s, q))),
    [filter, q],
  );

  // Older links pointed at sections of this page (/use-cases#lab-results).
  // Each scenario now has its own page.
  const anchor = decodeURIComponent(location.hash.slice(1));
  const legacyId = LEGACY_ANCHORS[anchor] ?? anchor;
  if (SCENARIOS.some((s) => s.id === legacyId)) return <Navigate to={scenarioPath(legacyId)} replace />;

  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = results.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const chooseFilter = (next: 'all' | CategoryId, jump = false) => {
    setParams(next === 'all' ? {} : { industry: next }, { replace: true, preventScrollReset: true });
    setPage(0);
    if (jump) window.setTimeout(() => scrollToId('browse'), 30);
  };
  const goToPage = (n: number) => {
    setPage(n);
    window.setTimeout(() => scrollToId('browse'), 30);
  };

  const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;
  const featured = FEATURED.map(byId);
  const collage = [byId('store-layout'), byId('lab-results'), byId('on-time-delivery')];

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title="Use cases: from early warning to lasting fix | SigmaSenseAI"
        description={DESCRIPTION}
        keywords="hospital readmissions, emergency department wait times, infection prevention, manufacturing defects, unplanned downtime, inventory stockouts, loan processing time, contact centre abandoned calls, surgery start times, warehouse picking errors, invoice processing, permit approval times, power restoration, DMAIC, process improvement software"
        canonicalPath="/use-cases"
        jsonLd={jsonLd}
      />
      <Navigation />

      <main>
        {/* Opening */}
        <section className="relative isolate overflow-hidden bg-gradient-to-br from-cyan-800 via-cyan-600 to-teal-400 pt-28 pb-14 sm:pt-32 lg:pb-16">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -right-32 top-10 h-[420px] w-[420px] rounded-full bg-sky-300/30 blur-3xl" />
            <div className="absolute -left-24 bottom-0 h-[360px] w-[360px] rounded-full bg-white/10 blur-3xl" />
          </div>
          <div className="pm-container grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
            <div>
              <p className="text-[14px] font-semibold text-cyan-100">Use cases</p>
              <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-white text-balance sm:text-5xl lg:text-6xl">
                Real problems, solved step by step.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/85">
                See how teams in hospitals, factories, warehouses, banks, shops, contact centres, councils and utilities use SigmaSense to catch problems early and make the fix last.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => scrollToId('browse')}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-cyan-900 shadow-lg transition hover:bg-cyan-50"
                >
                  Browse all {SCENARIOS.length} use cases
                  <i aria-hidden="true" className="ri-arrow-down-line" />
                </button>
                <button
                  type="button"
                  onClick={() => setDemoOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/40 bg-white/10 px-6 py-3 text-[15px] font-semibold text-white transition hover:bg-white/20"
                >
                  <i aria-hidden="true" className="ri-calendar-event-line" />
                  Book a demo
                </button>
              </div>
            </div>
            {/* Photo collage */}
            <div aria-hidden="true" className="hidden grid-cols-5 grid-rows-2 gap-3 sm:grid sm:h-[300px] lg:h-[340px]">
              <div className="col-span-3 row-span-2 overflow-hidden rounded-2xl shadow-xl ring-4 ring-white/20">
                <ScenarioPhoto scenario={collage[0]} sizes="320px" eager />
              </div>
              <div className="col-span-2 overflow-hidden rounded-2xl shadow-xl ring-4 ring-white/20">
                <ScenarioPhoto scenario={collage[1]} sizes="220px" eager />
              </div>
              <div className="col-span-2 overflow-hidden rounded-2xl shadow-xl ring-4 ring-white/20">
                <ScenarioPhoto scenario={collage[2]} sizes="220px" eager />
              </div>
            </div>
          </div>
        </section>

        {/* Use-case bar, stays under the site header */}
        <nav aria-label="Use cases" className="sticky top-[72px] z-30 border-b border-slate-200 bg-white/95 shadow-[0_6px_20px_-14px_rgba(11,31,41,0.3)] backdrop-blur">
          <div className="pm-container flex items-center gap-6 overflow-x-auto">
            <span className="shrink-0 py-4 text-[15px] font-semibold text-slate-900">Use cases</span>
            <ul className="flex shrink-0 items-center gap-1 text-[14px] text-slate-600">
              <li><button type="button" onClick={() => scrollToId('featured')} className="cursor-pointer whitespace-nowrap rounded-md px-3 py-2 hover:bg-slate-100 hover:text-slate-900">Featured</button></li>
              {CATEGORIES.slice(0, 3).map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => chooseFilter(c.id, true)} className="cursor-pointer whitespace-nowrap rounded-md px-3 py-2 hover:bg-slate-100 hover:text-slate-900">{c.label}</button>
                </li>
              ))}
              <li><button type="button" onClick={() => chooseFilter('all', true)} className="cursor-pointer whitespace-nowrap rounded-md px-3 py-2 font-medium text-cyan-700 hover:bg-cyan-50">Browse all use cases</button></li>
            </ul>
          </div>
        </nav>

        {/* Featured */}
        <section id="featured" aria-labelledby="featured-title" className="bg-[#FAF9F7] py-16 sm:py-20">
          <div className="pm-container">
            <h2 id="featured-title" className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-4xl">Featured scenarios</h2>
            <div className="mt-10 space-y-16 sm:mt-12 sm:space-y-20">
              {featured.map((s, i) => <FeaturedRow key={s.id} scenario={s} flip={i % 2 === 1} />)}
            </div>
          </div>
        </section>

        {/* Browse */}
        <section id="browse" aria-labelledby="browse-title" className="bg-white py-16 sm:py-20">
          <div className="pm-container">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="browse-title" className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-4xl">Browse all use cases</h2>
              <Link to="/case-studies" className="text-[15px] font-medium text-cyan-700 underline decoration-cyan-700/30 underline-offset-4 hover:text-cyan-900">
                Read customer case studies
              </Link>
            </div>

            <label className="mt-8 flex items-center gap-3 border-b-2 border-slate-200 pb-3 focus-within:border-cyan-600">
              <i aria-hidden="true" className="ri-search-line text-xl text-slate-500" />
              <span className="sr-only">Search use cases</span>
              <input
                type="search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(0); }}
                placeholder="Search, e.g. wait times, defects, deliveries"
                className="w-full bg-transparent text-[16px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </label>

            <div role="group" aria-label="Filter by industry" className="mt-5 flex flex-wrap gap-2">
              {[{ id: 'all' as const, label: 'All industries', count: SCENARIOS.length }, ...CATEGORIES.map((c) => ({ id: c.id, label: c.label, count: SCENARIOS.filter((s) => s.category === c.id).length }))].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => chooseFilter(f.id)}
                  className={`inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${
                    filter === f.id ? 'border-cyan-700 bg-cyan-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {f.label}
                  <span className={`rounded-full px-1.5 text-xs ${filter === f.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>{f.count}</span>
                </button>
              ))}
            </div>

            <p className="mt-8 font-mono text-[13px] text-slate-600" aria-live="polite">
              {results.length === 0
                ? 'No use cases match'
                : `Displaying ${current * PAGE_SIZE + 1}–${current * PAGE_SIZE + shown.length} (${results.length})`}
            </p>

            {results.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-10 text-center">
                <p className="text-slate-700">Nothing matches “{query}”{filter !== 'all' ? ' in this industry' : ''}.</p>
                <button
                  type="button"
                  onClick={() => { setQuery(''); chooseFilter('all'); }}
                  className="mt-4 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Clear search and filters
                </button>
              </div>
            ) : (
              <ul className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((s) => <li key={s.id}><ScenarioCard scenario={s} /></li>)}
              </ul>
            )}

            {pages > 1 && (
              <nav aria-label="Pages" className="mt-10 flex items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={current === 0}
                  onClick={() => goToPage(current - 1)}
                  className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-full border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <i aria-hidden="true" className="ri-arrow-left-s-line" />Previous
                </button>
                {Array.from({ length: pages }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    aria-current={n === current ? 'page' : undefined}
                    aria-label={`Page ${n + 1}`}
                    onClick={() => goToPage(n)}
                    className={`h-10 w-10 cursor-pointer rounded-full text-sm font-semibold ${n === current ? 'bg-cyan-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    {n + 1}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={current === pages - 1}
                  onClick={() => goToPage(current + 1)}
                  className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-full border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next<i aria-hidden="true" className="ri-arrow-right-s-line" />
                </button>
              </nav>
            )}
          </div>
        </section>

        {/* How every scenario runs */}
        <section aria-labelledby="loop-title" className="mb-16 bg-gradient-to-b from-cyan-50/70 to-white py-14 sm:py-16 lg:mb-24">
          <div className="pm-container">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="loop-title" className="text-2xl font-semibold tracking-[-0.02em] text-slate-900">Every scenario runs the same way</h2>
              <p className="text-[15px] text-slate-600">Agents suggest. People decide: nothing changes until someone approves it.</p>
            </div>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {LOOP.map((step, i) => (
                <li key={step.title} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <div className="flex items-center gap-3">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${['bg-rose-100 text-rose-700', 'bg-amber-100 text-amber-800', 'bg-cyan-100 text-cyan-800', 'bg-emerald-100 text-emerald-700'][i]}`}>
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

        <TryItBand onBookDemo={() => setDemoOpen(true)} />
      </main>

      <Footer />
      <BookDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
