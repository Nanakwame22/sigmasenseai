import type { Scenario } from './scenarios';
import { afterReadings, type ScenarioDetail } from './details';

export const fmt = (v: number, unit: string) => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;

/** Icon and one line for each workspace page or agent a scenario names. */
export const TOOL_INFO: Record<string, { icon: string; text: string }> = {
  'AI Agents inbox': { icon: 'ri-robot-2-line', text: 'Agents file what they notice here and wait for approval.' },
  'Action Tracker': { icon: 'ri-task-line', text: 'Every change as a task with an owner and a due date.' },
  'Root Cause Analysis': { icon: 'ri-node-tree', text: 'Fishbone, 5 whys and driver analysis in one place.' },
  'Control charts': { icon: 'ri-line-chart-line', text: 'Limits from your own data show what is normal.' },
  'DMAIC Projects': { icon: 'ri-flow-chart', text: 'Define, Measure, Analyze, Improve and Control, step by step.' },
  'Anomaly Detection': { icon: 'ri-radar-line', text: 'Finds when and where the unusual readings started.' },
  'SOP Builder': { icon: 'ri-file-text-line', text: 'Writes the new way of working up as a standard procedure.' },
  'KPI Scorecards': { icon: 'ri-dashboard-3-line', text: 'Breaks a figure down by site, team or supplier.' },
  Dashboard: { icon: 'ri-layout-grid-line', text: 'The figures that matter, on one screen.' },
  Kaizen: { icon: 'ri-lightbulb-flash-line', text: 'A short, focused event for a quick fix.' },
  'Hypothesis Testing': { icon: 'ri-scales-3-line', text: 'Checks a difference is real, not chance.' },
  Alerts: { icon: 'ri-notification-3-line', text: 'Email or Slack when a limit is crossed.' },
  'CPI Command Center': { icon: 'ri-pulse-line', text: 'Live clinical checks for today’s patients.' },
  'Audit Log': { icon: 'ri-history-line', text: 'A record of who approved what, and when.' },
  'Ask Sigma': { icon: 'ri-chat-smile-3-line', text: 'Ask questions about your data in plain English.' },
  'Advanced Forecasting': { icon: 'ri-stock-line', text: 'Where a metric is heading, with confidence bands.' },
  'What-If Analysis': { icon: 'ri-git-branch-line', text: 'Estimates the effect of a change before you make it.' },
  Simulations: { icon: 'ri-test-tube-line', text: 'Tries options such as a new rota on a model first.' },
  Metrics: { icon: 'ri-bar-chart-box-line', text: 'Every measure, its history, target and limits.' },
  Benchmarking: { icon: 'ri-medal-line', text: 'Compares your figures with a reference level.' },
  'Project Templates': { icon: 'ri-file-copy-2-line', text: 'Start a project from a ready-made plan.' },
  'ETL Pipelines': { icon: 'ri-database-2-line', text: 'Brings data in from your systems on a schedule.' },
  'Data Integration': { icon: 'ri-plug-line', text: 'Connects spreadsheets, databases and other tools.' },
  'API & Webhooks': { icon: 'ri-links-line', text: 'Send readings in and events out automatically.' },
  Clustering: { icon: 'ri-bubble-chart-line', text: 'Finds natural groups in data without being told.' },
  'Classification Models': { icon: 'ri-price-tag-3-line', text: 'Learns from past records to flag likely cases.' },
  'Automation Rules': { icon: 'ri-settings-4-line', text: 'When something happens, alert, email or create a task.' },
  'Data Quality': { icon: 'ri-shield-check-line', text: 'Catches missing or odd values before they mislead.' },
};

/** Started at, now, target and limit, with where the trend is heading. */
export function KeyNumbers({ scenario }: { scenario: Scenario }) {
  const m = scenario.metric;
  const now = m.values[m.values.length - 1];
  const heading = m.projected?.[m.projected.length - 1];
  const tiles = [
    { label: 'Usual level', value: fmt(m.values[0], m.unit), tone: 'text-slate-900', note: `${m.period} readings` },
    { label: 'Now', value: fmt(now, m.unit), tone: 'text-amber-600', note: heading !== undefined ? `Heading for ${fmt(heading, m.unit)}` : 'Outside its normal range' },
    { label: 'Target', value: fmt(m.target, m.unit), tone: 'text-teal-700', note: 'Where it should be' },
    { label: m.limitSide === 'upper' ? 'Upper limit' : 'Lower limit', value: fmt(m.limit, m.unit), tone: 'text-rose-600', note: 'Penalty, breach or harm' },
  ];
  return (
    <dl aria-label={`Key numbers for ${m.name}`} className="grid grid-cols-2 overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-28px_rgba(11,31,41,0.45)] ring-1 ring-slate-200 lg:grid-cols-4">
      {tiles.map((t, i) => (
        <div key={t.label} className={`p-5 sm:p-6 ${i % 2 === 1 ? 'border-l border-slate-200' : ''} ${i >= 2 ? 'border-t border-slate-200 lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}>
          <dt className="text-[13px] font-medium text-slate-500">{t.label}</dt>
          <dd className={`mt-1 text-3xl font-semibold tracking-[-0.02em] tabular-nums sm:text-4xl ${t.tone}`}>{t.value}</dd>
          <dd className="mt-1 text-[12.5px] text-slate-500">{t.note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the problem costs if nothing changes. */
export function ImpactCards({ impact }: { impact: ScenarioDetail['impact'] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {impact.map((item) => (
        <li key={item.label} className="relative overflow-hidden rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-400 to-amber-400" />
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
            <i aria-hidden="true" className={`${item.icon} text-xl`} />
          </span>
          <p className="mt-4 text-3xl font-semibold tracking-[-0.02em] text-slate-900 tabular-nums">{item.value}</p>
          <p className="mt-1 text-[14.5px] leading-snug text-slate-600">{item.label}</p>
        </li>
      ))}
    </ul>
  );
}

/** Causes found, as bars sorted by share, with the running total. */
export function CauseBars({ causes }: { causes: ScenarioDetail['causes'] }) {
  const max = Math.max(...causes.map((c) => c.share));
  const topTwo = causes.filter((c) => c.name !== 'Other').slice(0, 2).reduce((n, c) => n + c.share, 0);
  return (
    <figure className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-slate-900">What’s driving it</span>
        <span className="text-xs text-slate-500">Share of cases</span>
      </figcaption>
      <ul className="mt-5 space-y-4">
        {causes.map((c, i) => {
          const other = c.name === 'Other';
          const color = other ? 'bg-slate-300' : i === 0 ? 'bg-cyan-600' : i === 1 ? 'bg-cyan-500' : 'bg-cyan-300';
          return (
            <li key={c.name}>
              <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                <span className={other ? 'text-slate-500' : 'font-medium text-slate-800'}>{c.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">{c.share}%</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${(c.share / max) * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 rounded-xl bg-cyan-50 px-4 py-3 text-[13.5px] text-cyan-900">
        <strong className="font-semibold">The top two causes explain {topTwo}%</strong> of cases, so the fix starts there.
      </p>
    </figure>
  );
}

/** The changes made, with owners and timing. */
export function ActionPlan({ actions }: { actions: ScenarioDetail['actions'] }) {
  return (
    <figure className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-slate-900">Action plan</span>
        <span className="text-xs text-slate-500">In the Action Tracker</span>
      </figcaption>
      <ul className="mt-4 divide-y divide-slate-100">
        {actions.map((a) => (
          <li key={a.task} className="flex items-start gap-3 py-3.5">
            <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <i className="ri-check-line text-[13px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-medium leading-snug text-slate-900">{a.task}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-slate-500">
                <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="ri-user-3-line" />{a.owner}</span>
                <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="ri-calendar-line" />{a.week}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const BW = 460;
const BH = 230;
const BP = { top: 18, right: 96, bottom: 30, left: 10 };

/**
 * Readings before and after the fix, with the moment the fix went in, the new
 * control limits, the target and the limit.
 */
export function BeforeAfterChart({ metric, result }: { metric: Scenario['metric']; result: ScenarioDetail['result'] }) {
  const before = metric.values;
  const after = afterReadings(before[before.length - 1], result.value);
  const settled = after.slice(2);
  const mean = settled.reduce((a, b) => a + b, 0) / settled.length;
  const sd = Math.sqrt(settled.reduce((a, b) => a + (b - mean) ** 2, 0) / settled.length);
  const half = Math.max(sd * 3, Math.abs(metric.limit - metric.target) * 0.08);
  const band = [mean - half, mean + half];

  const all = [...before, ...after, metric.target, metric.limit, ...band];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const span = hi - lo || 1;
  const min = lo - span * 0.1;
  const max = hi + span * 0.1;
  const count = before.length + after.length;
  const x = (i: number) => BP.left + (i / (count - 1)) * (BW - BP.left - BP.right);
  const y = (v: number) => BP.top + (1 - (v - min) / (max - min)) * (BH - BP.top - BP.bottom);
  const pts = (vals: number[], offset: number) => vals.map((v, i) => `${x(i + offset).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const fixX = (x(before.length - 1) + x(before.length)) / 2;

  const label =
    `${metric.name} before and after the fix: from ${fmt(before[before.length - 1], metric.unit)} to about ${fmt(result.value, metric.unit)}, ` +
    `inside new control limits of ${fmt(band[0], metric.unit)} to ${fmt(band[1], metric.unit)}. Target ${fmt(metric.target, metric.unit)}, limit ${fmt(metric.limit, metric.unit)}.`;

  return (
    <figure className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-slate-900">Before and after</span>
        <span className="text-xs text-slate-500">{metric.period}</span>
      </figcaption>
      <svg viewBox={`0 0 ${BW} ${BH}`} className="mt-3 h-auto w-full" role="img" aria-label={label}>
        <rect x={fixX} y={BP.top} width={BW - BP.right - fixX} height={BH - BP.top - BP.bottom} fill="#ECFDF5" />
        <rect x={fixX} y={y(band[1])} width={BW - BP.right - fixX} height={Math.max(2, y(band[0]) - y(band[1]))} fill="#A7F3D0" opacity="0.55" />
        <line x1={BP.left} x2={BW - BP.right} y1={y(metric.limit)} y2={y(metric.limit)} stroke="#F43F5E" strokeWidth="1.25" strokeDasharray="4 4" />
        <text x={BW - BP.right + 6} y={y(metric.limit) + 4} fontSize="13" fill="#E11D48" fontWeight="600">Limit {fmt(metric.limit, metric.unit)}</text>
        <line x1={BP.left} x2={BW - BP.right} y1={y(metric.target)} y2={y(metric.target)} stroke="#0D9488" strokeWidth="1.25" strokeDasharray="2 4" />
        <text x={BW - BP.right + 6} y={y(metric.target) + 4} fontSize="13" fill="#0F766E" fontWeight="600">Target {fmt(metric.target, metric.unit)}</text>
        <line x1={fixX} x2={fixX} y1={BP.top} y2={BH - BP.bottom} stroke="#334155" strokeWidth="1" strokeDasharray="3 3" />
        <text x={fixX - 6} y={BH - 8} fontSize="13" fill="#475569" textAnchor="end">Before</text>
        <text x={fixX + 6} y={BH - 8} fontSize="13" fill="#047857" fontWeight="600">Fix in place</text>
        <polyline points={pts([before[before.length - 1], ...after], before.length - 1)} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={pts(before, 0)} fill="none" stroke="#0891B2" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {before.map((v, i) => <circle key={`b${i}`} cx={x(i)} cy={y(v)} r="2.5" fill="#fff" stroke="#0891B2" strokeWidth="1.5" />)}
        {after.map((v, i) => <circle key={`a${i}`} cx={x(before.length + i)} cy={y(v)} r={i === after.length - 1 ? 4.5 : 2.5} fill={i === after.length - 1 ? '#059669' : '#fff'} stroke="#059669" strokeWidth="1.5" />)}
      </svg>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-cyan-600" />Before</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-emerald-600" />After</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-emerald-200" />New control limits</span>
      </p>
    </figure>
  );
}

/** Before and after, how much it moved, and how long it took. */
export function ResultTiles({ scenario, result }: { scenario: Scenario; result: ScenarioDetail['result'] }) {
  const m = scenario.metric;
  const now = m.values[m.values.length - 1];
  const diff = result.value - now;
  const pct = m.unit === '%' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts` : `${diff > 0 ? '+' : '−'}${Math.round(Math.abs(diff / now) * 100)}%`;
  const tiles = [
    { label: m.name, value: `${fmt(now, m.unit)} → ${fmt(result.value, m.unit)}`, icon: 'ri-line-chart-line' },
    { label: 'Change', value: pct, icon: m.limitSide === 'upper' ? 'ri-arrow-down-line' : 'ri-arrow-up-line' },
    { label: 'From first warning to result', value: `${result.weeks} ${result.weeks === 1 ? 'week' : 'weeks'}`, icon: 'ri-timer-line' },
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-2xl bg-white/95 p-6 shadow-[0_20px_40px_-24px_rgba(4,47,46,0.6)]">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
            <i aria-hidden="true" className={`${t.icon} text-xl`} />
          </span>
          <p className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-slate-900 tabular-nums sm:text-3xl">{t.value}</p>
          <p className="mt-1 text-[14px] text-slate-600">{t.label}</p>
        </li>
      ))}
    </ul>
  );
}

/** The workspace pages and agents this scenario uses. */
export function ToolsGrid({ scenario }: { scenario: Scenario }) {
  const names = [...new Set(scenario.steps.flatMap((s) => s.where))];
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {names.map((name) => {
        const info = TOOL_INFO[name] ?? { icon: 'ri-apps-line', text: '' };
        return (
          <li key={name} className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-50 to-teal-50 text-cyan-700">
              <i aria-hidden="true" className={`${info.icon} text-lg`} />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-slate-900">{name}</span>
              <span className="mt-0.5 block text-[13.5px] leading-snug text-slate-600">{info.text}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** What the Early Warning agent checked, and why no ordinary alert fired. */
export function WarningChecks({ metric }: { metric: Scenario['metric'] }) {
  const trending = Boolean(metric.projected?.length);
  const rows = trending
    ? [
        { flagged: true, name: 'Trend test', result: 'Readings moving steadily toward the limit' },
        { flagged: true, name: 'Shift test', result: `Level has moved away from the usual ${fmt(metric.values[0], metric.unit)}` },
        { flagged: false, name: 'Hard limit', result: `${fmt(metric.limit, metric.unit)} not crossed, so no ordinary alert yet` },
      ]
    : [
        { flagged: true, name: 'Control-chart rules', result: 'Latest readings far outside the normal range' },
        { flagged: false, name: 'Trend test', result: 'A sudden jump, not a slow drift' },
        { flagged: false, name: 'Hard limit', result: `${fmt(metric.limit, metric.unit)} not crossed, so no ordinary alert yet` },
      ];
  return (
    <figure className="mt-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-slate-900">What the agent checked</span>
        <span className="text-xs text-slate-500">Every hour</span>
      </figcaption>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.name} className="flex items-start gap-3">
            <span
              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${r.flagged ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}
            >
              <i aria-hidden="true" className={r.flagged ? 'ri-error-warning-line text-sm' : 'ri-subtract-line text-sm'} />
              <span className="sr-only">{r.flagged ? 'Flagged:' : 'Not flagged:'}</span>
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold text-slate-900">{r.name}</span>
              <span className="block text-[13.5px] leading-snug text-slate-600">{r.result}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
