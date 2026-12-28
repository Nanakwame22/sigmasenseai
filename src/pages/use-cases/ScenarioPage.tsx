import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import BookDemoModal from '../home/components/BookDemoModal';
import SEOHead from '../../components/common/SEOHead';
import { CATEGORIES, SCENARIOS } from './scenarios';
import { DETAILS } from './details';
import TrendSketch from './TrendSketch';
import { AgentNotice, CATEGORY_TONE, LOOP, SITE_URL, ScenarioCard, ScenarioPhoto, TryItBand, scenarioPath } from './parts';
import { ActionPlan, BeforeAfterChart, CauseBars, ImpactCards, KeyNumbers, ResultTiles, TOOL_INFO, ToolsGrid, WarningChecks } from './visuals';

const ILLUSTRATION = 'Example scenario. The organisation and all figures are illustrations, not customer results.';

/** One example scenario on its own page: /use-cases/:scenarioId */
export default function ScenarioPage() {
  const { scenarioId } = useParams();
  const [demoOpen, setDemoOpen] = useState(false);
  const index = SCENARIOS.findIndex((s) => s.id === scenarioId);
  const scenario = SCENARIOS[index];
  const detail = scenario ? DETAILS[scenario.id] : undefined;

  // Moving between scenario pages should start at the top, like a new page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [scenarioId]);

  if (!scenario || !detail) return <Navigate to="/use-cases" replace />;

  const category = CATEGORIES.find((c) => c.id === scenario.category)!;
  const prev = SCENARIOS[(index - 1 + SCENARIOS.length) % SCENARIOS.length];
  const next = SCENARIOS[(index + 1) % SCENARIOS.length];
  // Same industry first, then the rest in page order.
  const more = [
    ...SCENARIOS.filter((s) => s.category === scenario.category && s.id !== scenario.id),
    ...SCENARIOS.filter((s) => s.category !== scenario.category),
  ].slice(0, 3);

  const stepVisuals = [
    <div key="notice">
      <AgentNotice notice={scenario.notice} />
      <WarningChecks metric={scenario.metric} />
    </div>,
    <CauseBars key="causes" causes={detail.causes} />,
    <ActionPlan key="plan" actions={detail.actions} />,
    <BeforeAfterChart key="after" metric={scenario.metric} result={detail.result} />,
  ];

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
        <section className="relative isolate overflow-hidden bg-gradient-to-br from-cyan-800 via-cyan-600 to-teal-400 pt-28 pb-24 sm:pt-32 sm:pb-28">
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
                <ul className="mt-7 flex flex-wrap gap-2 text-[13px] font-semibold">
                  <li><a href="#problem" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-white ring-1 ring-white/30 hover:bg-white/25"><i aria-hidden="true" className="ri-error-warning-line" />The business problem</a></li>
                  <li><a href="#solution" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-white ring-1 ring-white/30 hover:bg-white/25"><i aria-hidden="true" className="ri-lightbulb-line" />The SigmaSense solution</a></li>
                  <li><a href="#result" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-white ring-1 ring-white/30 hover:bg-white/25"><i aria-hidden="true" className="ri-trophy-line" />The result</a></li>
                </ul>
              </div>
              <div className="overflow-hidden rounded-2xl shadow-2xl ring-4 ring-white/20">
                <div className="aspect-[16/10]">
                  <ScenarioPhoto scenario={scenario} sizes="(min-width: 1024px) 540px, 100vw" eager />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Key numbers, overlapping the opening */}
        <div className="pm-container relative z-10 -mt-14 sm:-mt-16">
          <KeyNumbers scenario={scenario} />
        </div>

        {/* The business problem */}
        <section id="problem" aria-labelledby="problem-title" className="scroll-mt-24 bg-white py-16 sm:py-20">
          <div className="pm-container">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-rose-600">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50"><i aria-hidden="true" className="ri-error-warning-line" /></span>
              The business problem
            </p>
            <h2 id="problem-title" className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-[-0.02em] text-slate-900 text-balance sm:text-4xl">
              {scenario.notice.title}.
            </h2>

            <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
              <div>
                <p className="text-[18px] leading-relaxed text-slate-700">{scenario.problem}</p>
                <p className="mt-4 text-[16px] leading-relaxed text-slate-600">{detail.context}</p>

                <div className="mt-8 rounded-2xl border-l-4 border-amber-400 bg-amber-50/70 p-5 sm:p-6">
                  <h3 className="flex items-center gap-2 text-[15px] font-semibold text-amber-900">
                    <i aria-hidden="true" className="ri-eye-off-line" />
                    Why nobody acted yet
                  </h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-amber-950/80">{detail.whyMissed}</p>
                </div>

                <h3 className="mt-8 text-[15px] font-semibold text-slate-900">Who it affects</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {detail.affects.map((a) => (
                    <li key={a} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[13.5px] font-medium text-slate-700">
                      <i aria-hidden="true" className="ri-user-3-line text-slate-400" />{a}
                    </li>
                  ))}
                </ul>
              </div>

              <figure className="self-start rounded-2xl bg-[#FAF9F7] p-5 ring-1 ring-slate-200 sm:p-6">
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
            </div>

            <h3 className="mt-14 text-xl font-semibold tracking-[-0.01em] text-slate-900">What it costs if nothing changes</h3>
            <div className="mt-5">
              <ImpactCards impact={detail.impact} />
            </div>
            <p className="mt-4 text-xs text-slate-500">{ILLUSTRATION}</p>
          </div>
        </section>

        {/* The solution */}
        <section id="solution" aria-labelledby="solution-title" className="scroll-mt-24 bg-[#FAF9F7] py-16 sm:py-20">
          <div className="pm-container">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-cyan-700">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-cyan-50"><i aria-hidden="true" className="ri-lightbulb-line" /></span>
              The SigmaSense solution
            </p>
            <h2 id="solution-title" className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-[-0.02em] text-slate-900 text-balance sm:text-4xl">
              From first warning to a fix that lasts, in four steps.
            </h2>

            {/* The four steps at a glance */}
            <ol aria-label="The four steps" className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {LOOP.map((l, i) => (
                <li key={l.title}>
                  <a href={`#step-${i + 1}`} className="group flex h-full items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition hover:ring-cyan-300">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-600 to-teal-500 text-white">
                      <i aria-hidden="true" className={`${l.icon} text-lg`} />
                    </span>
                    <span>
                      <span className="block text-[12px] font-medium text-slate-500">Step {i + 1}</span>
                      <span className="block text-[14.5px] font-semibold text-slate-900 group-hover:text-cyan-800">{l.title}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ol>

            <ol className="mt-14 space-y-16 sm:space-y-20">
              {scenario.steps.map((step, i) => (
                <li key={step.title} id={`step-${i + 1}`} className="scroll-mt-28 grid items-start gap-8 lg:grid-cols-2 lg:gap-14">
                  <div className={i % 2 === 1 ? 'lg:order-2' : ''}>
                    <span className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-[12.5px] font-semibold text-white">
                      <i aria-hidden="true" className={LOOP[i].icon} />Step {i + 1}
                    </span>
                    <h3 className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-slate-900">
                      <span className="sr-only">Step {i + 1}: </span>{step.title}
                    </h3>
                    <p className="mt-3 text-[16.5px] leading-relaxed text-slate-700">{step.text}</p>
                    <p className="mt-3 text-[15px] leading-relaxed text-slate-600">{step.detail}</p>
                    <p className="mt-5 text-[12.5px] font-semibold text-slate-500">Where in SigmaSense</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {step.where.map((w) => (
                        <li key={w} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12.5px] font-medium text-slate-700 ring-1 ring-slate-200">
                          <i aria-hidden="true" className={`${TOOL_INFO[w]?.icon ?? 'ri-apps-line'} text-cyan-700`} />{w}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className={i % 2 === 1 ? 'lg:order-1' : ''}>{stepVisuals[i]}</div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The result */}
        <section id="result" aria-labelledby="result-title" className="relative isolate scroll-mt-24 overflow-hidden bg-gradient-to-br from-emerald-700 via-teal-600 to-cyan-600 py-16 sm:py-20">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/15 blur-3xl" />
            <div className="absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-amber-300/20 blur-3xl" />
          </div>
          <div className="pm-container">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-50">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/15"><i aria-hidden="true" className="ri-trophy-line" /></span>
              The result
            </p>
            <h2 id="result-title" className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-[-0.02em] text-white text-balance sm:text-4xl">
              {detail.result.wins[0]}.
            </h2>
            <div className="mt-10">
              <ResultTiles scenario={scenario} result={detail.result} />
            </div>
            <ul className="mt-8 grid gap-3 sm:grid-cols-3">
              {detail.result.wins.map((w) => (
                <li key={w} className="flex items-start gap-2.5 text-[15px] leading-snug text-white">
                  <i aria-hidden="true" className="ri-checkbox-circle-fill mt-0.5 text-lg text-emerald-200" />{w}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs text-white/75">{ILLUSTRATION}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/product-tour"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-emerald-900 shadow-lg transition hover:bg-emerald-50"
              >
                See it in the product tour
                <i aria-hidden="true" className="ri-arrow-right-line" />
              </Link>
              <button
                type="button"
                onClick={() => setDemoOpen(true)}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-white/40 bg-white/10 px-6 py-3 text-[15px] font-semibold text-white transition hover:bg-white/20"
              >
                <i aria-hidden="true" className="ri-calendar-event-line" />
                Book a demo
              </button>
            </div>
          </div>
        </section>

        {/* Tools used */}
        <section aria-labelledby="tools-title" className="bg-white py-16 sm:py-20">
          <div className="pm-container">
            <h2 id="tools-title" className="text-2xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-3xl">SigmaSense tools used here</h2>
            <p className="mt-2 max-w-2xl text-[15px] text-slate-600">Every page and agent named in this scenario is part of the product today.</p>
            <div className="mt-8">
              <ToolsGrid scenario={scenario} />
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
