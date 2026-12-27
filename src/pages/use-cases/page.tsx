import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import { CATEGORIES, LEGACY_ANCHORS, SCENARIOS, type CategoryId } from './scenarios';
import { LOOP, SITE_URL, ScenarioCard, TryItBand, scenarioPath } from './parts';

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
      url: `${SITE_URL}${scenarioPath(s.id)}`,
    })),
  },
];

const isCategory = (v: string | null): v is CategoryId => CATEGORIES.some((c) => c.id === v);

export default function UseCasesPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [demoOpen, setDemoOpen] = useState(false);

  // Older links pointed at sections of this page (/use-cases#lab-results).
  // Each scenario now has its own page.
  const anchor = decodeURIComponent(location.hash.slice(1));
  const legacyId = LEGACY_ANCHORS[anchor] ?? anchor;
  if (SCENARIOS.some((s) => s.id === legacyId)) return <Navigate to={scenarioPath(legacyId)} replace />;

  const industry = params.get('industry');
  const filter: 'all' | CategoryId = isCategory(industry) ? industry : 'all';
  const chooseFilter = (next: 'all' | CategoryId) => {
    setParams(next === 'all' ? {} : { industry: next }, { replace: true, preventScrollReset: true });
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
                {SCENARIOS.length} example scenarios across {CATEGORIES.length} industries show how SigmaSense works day to day. Pick one to read it.
              </p>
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
                <section key={g.id} aria-labelledby={`group-${g.id}-title`}>
                  <h3 id={`group-${g.id}-title`} className="flex items-center gap-2 text-sm font-semibold text-slate-500">
                    <i aria-hidden="true" className={`${g.icon} text-base text-cyan-700`} />
                    <span className="text-slate-900">{g.label}</span>
                    <span>· {g.items.length} {g.items.length === 1 ? 'scenario' : 'scenarios'}</span>
                  </h3>
                  <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {g.items.map((s) => (
                      <li key={s.id}><ScenarioCard scenario={s} /></li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </section>

        <TryItBand onBookDemo={() => setDemoOpen(true)} />
      </main>

      <Footer />
      <BookDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
