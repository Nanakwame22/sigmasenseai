import { Link } from 'react-router-dom';
import TrendSketch from './TrendSketch';
import type { Scenario } from './scenarios';

export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://www.sigmasenseai.com';

export const LOOP = [
  { icon: 'ri-radar-line', title: 'Notice early', text: 'Agents check your metrics every hour and flag trouble before a limit is crossed.' },
  { icon: 'ri-search-eye-line', title: 'Find the cause', text: 'Charts, root cause tools and plain-English questions show why it is happening.' },
  { icon: 'ri-flow-chart', title: 'Fix it', text: 'Run the change as a DMAIC project or a quick Kaizen, with owners and due dates.' },
  { icon: 'ri-shield-check-line', title: 'Make it stick', text: 'A control plan and months of watching make sure the gain holds.' },
];

export const scenarioPath = (id: string) => `/use-cases/${id}`;

export function AgentNotice({ notice }: { notice: Scenario['notice'] }) {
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

/** The problem in words plus the metric's trend chart. */
export function ProblemPanel({ scenario }: { scenario: Scenario }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-slate-900">The problem</h2>
      <p className="mt-2 text-[17px] leading-relaxed text-slate-600">{scenario.problem}</p>
      <figure className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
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
  );
}

/** The four steps, each with the pages used and optional extra detail. */
export function StepList({ scenario }: { scenario: Scenario }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-slate-900">What happens in SigmaSense</h2>
      <ol className="mt-3 space-y-4">
        {scenario.steps.map((step, i) => (
          <li key={step.title} className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-semibold text-white" aria-hidden="true">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-semibold text-slate-900">
                <span className="sr-only">Step {i + 1}: </span>{step.title}
              </h3>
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
    </div>
  );
}

/** A scenario's photo, stored in public/use-cases at two widths. */
export function ScenarioPhoto({
  scenario,
  sizes,
  className = '',
  eager = false,
}: {
  scenario: Scenario;
  sizes: string;
  className?: string;
  eager?: boolean;
}) {
  const base = `/use-cases/${scenario.id}`;
  return (
    <img
      src={`${base}-1200.webp`}
      srcSet={`${base}-640.webp 640w, ${base}-1200.webp 1200w`}
      sizes={sizes}
      alt={scenario.photoAlt}
      width={1200}
      height={750}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={`h-full w-full object-cover ${className}`}
    />
  );
}

/** Light accent colours per industry, for the tag on each card. */
export const CATEGORY_TONE: Record<string, string> = {
  healthcare: 'bg-rose-50 text-rose-700',
  manufacturing: 'bg-amber-50 text-amber-800',
  'supply-chain': 'bg-sky-50 text-sky-700',
  financial: 'bg-emerald-50 text-emerald-700',
  retail: 'bg-indigo-50 text-indigo-700',
  technology: 'bg-cyan-50 text-cyan-800',
  service: 'bg-orange-50 text-orange-700',
  public: 'bg-teal-50 text-teal-800',
  energy: 'bg-yellow-50 text-yellow-800',
};

/** A picture card that links to a scenario's own page. */
export function ScenarioCard({ scenario }: { scenario: Scenario }) {
  return (
    <Link
      to={scenarioPath(scenario.id)}
      className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition hover:-translate-y-1 hover:shadow-[0_24px_50px_-24px_rgba(11,31,41,0.4)] hover:ring-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 motion-reduce:hover:translate-y-0"
    >
      <span className="relative block aspect-[16/10] overflow-hidden bg-slate-100">
        <ScenarioPhoto scenario={scenario} sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" className="transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:group-hover:scale-100" />
        <span className={`absolute left-3 top-3 rounded-md px-2 py-1 text-[11.5px] font-semibold shadow-sm ring-1 ring-black/5 ${CATEGORY_TONE[scenario.category] ?? 'bg-white text-slate-800'}`}>
          {scenario.industry}
        </span>
      </span>
      <span className="flex flex-1 flex-col p-5">
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500">
          <i aria-hidden="true" className={`${scenario.icon} text-sm text-slate-400`} />
          {scenario.metric.name}
        </span>
        <span className="mt-2 text-[17px] font-semibold leading-snug text-slate-900 group-hover:text-cyan-800">{scenario.title}</span>
        <span className="mt-2 text-[14px] leading-relaxed text-slate-600">{scenario.summary}</span>
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-cyan-700">
          Read the scenario
          <i aria-hidden="true" className="ri-arrow-right-line transition-transform group-hover:translate-x-0.5" />
        </span>
      </span>
    </Link>
  );
}

/** Closing call to action shared by the list and the scenario pages. */
export function TryItBand({ onBookDemo }: { onBookDemo: () => void }) {
  return (
    <section className="bg-white px-4 pb-16 sm:px-6 lg:pb-24">
      <div className="relative isolate mx-auto max-w-[1240px] overflow-hidden rounded-[32px] bg-gradient-to-br from-cyan-800 via-cyan-700 to-teal-600 px-6 py-16 text-center sm:px-12 lg:py-20">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/15 blur-3xl" />
          <div className="absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-amber-300/25 blur-3xl" />
        </div>
        <h2 className="mx-auto max-w-2xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-white text-balance sm:text-5xl">
          Try it on your own numbers.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-white/85">
          Upload a spreadsheet or connect a system, and see the same steps on your own data.
        </p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            to="/auth/signup"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-[15px] font-semibold text-cyan-900 shadow-lg transition hover:bg-cyan-50"
          >
            Start free trial
            <i aria-hidden="true" className="ri-arrow-right-line" />
          </Link>
          <button
            type="button"
            onClick={onBookDemo}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-white/40 bg-white/10 px-8 py-4 text-[15px] font-semibold text-white transition hover:bg-white/20"
          >
            <i aria-hidden="true" className="ri-calendar-event-line" />
            Book a demo
          </button>
        </div>
        <p className="mt-6 text-[13px] text-white/75">14-day free trial · No credit card · Cancel anytime</p>
      </div>
    </section>
  );
}
