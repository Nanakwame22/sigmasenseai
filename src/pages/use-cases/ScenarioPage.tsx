import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import { CATEGORIES, SCENARIOS } from './scenarios';
import { CATEGORY_TONE, ProblemPanel, SITE_URL, ScenarioCard, ScenarioPhoto, StepList, TryItBand, scenarioPath } from './parts';

/** One example scenario on its own page: /use-cases/:scenarioId */
export default function ScenarioPage() {
  const { scenarioId } = useParams();
  const [demoOpen, setDemoOpen] = useState(false);
  const index = SCENARIOS.findIndex((s) => s.id === scenarioId);
  const scenario = SCENARIOS[index];

  // Moving between scenario pages should start at the top, like a new page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [scenarioId]);

  if (!scenario) return <Navigate to="/use-cases" replace />;

  const category = CATEGORIES.find((c) => c.id === scenario.category)!;
  const prev = SCENARIOS[(index - 1 + SCENARIOS.length) % SCENARIOS.length];
  const next = SCENARIOS[(index + 1) % SCENARIOS.length];
  // Same industry first, then the rest in page order.
  const more = [
    ...SCENARIOS.filter((s) => s.category === scenario.category && s.id !== scenario.id),
    ...SCENARIOS.filter((s) => s.category !== scenario.category),
  ].slice(0, 3);

  const url = `${SITE_URL}${scenarioPath(scenario.id)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `${scenario.title} | SigmaSenseAI`,
    url,
    description: scenario.summary,
    isPartOf: { '@type': 'WebSite', name: 'SigmaSenseAI', url: SITE_URL },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Use Cases', item: `${SITE_URL}/use-cases` },
        { '@type': 'ListItem', position: 3, name: scenario.title, item: url },
      ],
    },
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title={`${scenario.title} | Use cases | SigmaSenseAI`}
        description={`${scenario.industry} example: ${scenario.summary}`}
        keywords={`${scenario.industry}, ${scenario.metric.name}, process improvement, early warning, DMAIC, SigmaSenseAI`}
        canonicalPath={scenarioPath(scenario.id)}
        jsonLd={jsonLd}
      />
      <Navigation />

      <main>
        {/* Opening */}
        <section className="relative isolate overflow-hidden bg-gradient-to-br from-cyan-800 via-cyan-600 to-teal-400 pt-28 pb-14 sm:pt-32 sm:pb-16">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -right-32 top-10 h-[420px] w-[420px] rounded-full bg-sky-300/30 blur-3xl" />
            <div className="absolute -left-24 bottom-0 h-[360px] w-[360px] rounded-full bg-white/10 blur-3xl" />
          </div>
          <div className="pm-container">
            <nav aria-label="Breadcrumb">
              <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-white/75">
                <li><Link to="/use-cases" className="hover:text-white hover:underline">Use cases</Link></li>
                <li aria-hidden="true"><i className="ri-arrow-right-s-line" /></li>
                <li><Link to={`/use-cases?industry=${category.id}`} className="hover:text-white hover:underline">{category.label}</Link></li>
              </ol>
            </nav>
            <div className="mt-8 grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)]">
              <div>
                <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px] font-semibold ${CATEGORY_TONE[scenario.category]}`}>
                  <i aria-hidden="true" className={scenario.icon} />
                  {scenario.industry}
                </span>
                <h1 className="mt-5 text-4xl font-semibold leading-[1.06] tracking-[-0.03em] text-white text-balance sm:text-5xl">
                  {scenario.title}
                </h1>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/85">{scenario.summary}</p>
              </div>
              <div className="overflow-hidden rounded-2xl shadow-2xl ring-4 ring-white/20">
                <div className="aspect-[16/10]">
                  <ScenarioPhoto scenario={scenario} sizes="(min-width: 1024px) 540px, 100vw" eager />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* The scenario */}
        <section className="pm-section bg-[#FAF9F7]">
          <div className="pm-container grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <ProblemPanel scenario={scenario} />
            </div>
            <div>
              <StepList scenario={scenario} />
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
                  onClick={() => setDemoOpen(true)}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-[15px] font-semibold text-slate-900 transition hover:border-slate-400"
                >
                  <i aria-hidden="true" className="ri-calendar-event-line text-cyan-700" />
                  Book a demo
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Previous / next */}
        <nav aria-label="More scenarios" className="border-y border-slate-200 bg-white">
          <div className="pm-container grid grid-cols-2 divide-x divide-slate-200">
            <Link to={scenarioPath(prev.id)} className="group py-6 pr-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600">
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-500">
                <i aria-hidden="true" className="ri-arrow-left-line transition-transform group-hover:-translate-x-0.5" />Previous
              </span>
              <span className="mt-1 block font-semibold leading-snug text-slate-900 group-hover:text-cyan-700">{prev.title}</span>
            </Link>
            <Link to={scenarioPath(next.id)} className="group py-6 pl-4 text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 sm:pl-8">
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-500">
                Next<i aria-hidden="true" className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="mt-1 block font-semibold leading-snug text-slate-900 group-hover:text-cyan-700">{next.title}</span>
            </Link>
          </div>
        </nav>

        {/* Related */}
        <section aria-labelledby="more-title" className="pm-section bg-white">
          <div className="pm-container">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="more-title" className="text-2xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-3xl">More scenarios</h2>
              <Link to="/use-cases" className="inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 hover:text-cyan-800">
                All {SCENARIOS.length} use cases <i aria-hidden="true" className="ri-arrow-right-line" />
              </Link>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {more.map((s) => <ScenarioCard key={s.id} scenario={s} />)}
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
