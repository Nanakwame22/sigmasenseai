import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Chart from './Chart';
import { KPIS, analyze, fmt, fmtDate, signed, type KpiKey, type WindowDays } from '../sample';

const KPI_ORDER: KpiKey[] = ['ed', 'lab', 'readmit'];
const WINDOWS: WindowDays[] = [7, 30, 90];

function strength(r: number) {
  const a = Math.abs(r);
  return a >= 0.7 ? 'strongly' : a >= 0.4 ? 'moderately' : 'weakly';
}

function verdict(change: number) {
  if (change > 3) return 'rose';
  if (change < -3) return 'fell';
  return 'held steady';
}

/**
 * The homepage walkthrough: one sample selection carried through decision,
 * scope, a live control, evidence, the exception, a comparison and the next
 * step. All numbers are computed from ../sample.ts.
 */
export default function Story() {
  const [kpi, setKpi] = useState<KpiKey>('ed');
  const [win, setWin] = useState<WindowDays>(90);
  const f = useMemo(() => analyze(kpi, win), [kpi, win]);
  const alt = useMemo(() => analyze(kpi === 'lab' ? 'ed' : 'lab', win), [kpi, win]);
  const def = f.def;
  const d = def.decimals;
  const lastTen = f.days.slice(-10).reverse();
  const sharedRange: [number, number] = [
    Math.min(...f.days.map(x => x.value), ...alt.days.map(x => x.value), def.threshold, alt.def.threshold) * 0.9,
    Math.max(...f.days.map(x => x.value), ...alt.days.map(x => x.value), def.threshold, alt.def.threshold) * 1.06,
  ];
  const driverSays =
    f.correlation < 0
      ? `When ${def.driverName.toLowerCase()} goes down, ${def.short.toLowerCase()} goes up.`
      : `${def.driverName} and ${def.short.toLowerCase()} rise together.`;
  const exceptionMatters = Math.abs(f.changePct - f.changePctWithout) >= 2;

  return (
    <div className="story">
      {/* Decision */}
      <section id="features" className="story-decision wrap" aria-labelledby="decision-title">
        <h2 id="decision-title" className="story-h2">
          {def.name} {verdict(f.changePct)} {f.changePct > 3 || f.changePct < -3 ? `${Math.abs(f.changePct).toFixed(0)}%` : ''} over {win} days.
          {' '}It moves {strength(f.correlation)} with {def.driverName.toLowerCase()}.
        </h2>
        <dl className="story-figures">
          <div><dt>First {Math.max(2, Math.round(win / 4))} days</dt><dd className="num">{fmt(f.start, d)} <small>{def.unit}</small></dd></div>
          <div><dt>Last {Math.max(2, Math.round(win / 4))} days</dt><dd className="num">{fmt(f.end, d)} <small>{def.unit}</small></dd></div>
          <div><dt>Days over the {def.threshold} {def.unit} limit</dt><dd className="num">{f.daysOver} <small>of {win}</small></dd></div>
          <div><dt>Link to {def.driverName.toLowerCase()}</dt><dd className="num">r = {f.correlation.toFixed(2).replace('-', '−')}</dd></div>
        </dl>
        <p className="story-note">Sample data. In the product these figures come from your connected sources.</p>
      </section>

      {/* Scope + Try it */}
      <section id="how-it-works" className="story-try" aria-labelledby="try-title">
        <div className="wrap story-try-grid">
          <div className="story-try-head">
            <h2 id="try-title" className="story-h2 story-h2--sm">Pick a KPI and a time window.</h2>
            <p className="story-scope">
              <strong>{def.site}</strong>
              <span className="num">{fmtDate(f.days[0].date, true)} – {fmtDate(f.days[f.days.length - 1].date, true)}</span>
              <span>{def.unitLong}</span>
            </p>
          </div>

          <div className="story-chart">
            <Chart days={f.days} def={def} exception={f.exception} title={`${def.name}, last ${win} days, with the ${def.threshold} ${def.unit} limit`} />
            <p className="story-answer" aria-live="polite">
              <span className="num">{fmt(f.start, d)} → {fmt(f.end, d)} {def.unit}</span>
              <span className="num">{signed(f.changePct)}</span>
              <span>{driverSays}</span>
            </p>
          </div>

          <div className="story-controls" role="group" aria-label="Sample analysis controls">
            <fieldset>
              <legend>KPI</legend>
              <div className="seg">
                {KPI_ORDER.map(k => (
                  <button key={k} type="button" aria-pressed={kpi === k} onClick={() => setKpi(k)}>{KPIS[k].name}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Window</legend>
              <div className="seg">
                {WINDOWS.map(w => (
                  <button key={w} type="button" aria-pressed={win === w} onClick={() => setWin(w)}>{w} days</button>
                ))}
              </div>
            </fieldset>
          </div>
        </div>
      </section>

      {/* Evidence */}
      <section className="story-evidence wrap" aria-labelledby="evidence-title">
        <h2 id="evidence-title" className="story-h2 story-h2--sm">The records behind it.</h2>
        <div className="table-scroll">
          <table className="story-table">
            <caption>Last 10 days of the selection above. Sample data.</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="r">{def.name} ({def.unit})</th>
                <th scope="col" className="r">{def.driverName} ({def.driverUnit})</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {lastTen.map(row => {
                const over = row.value > def.threshold;
                const isExc = row === f.exception;
                return (
                  <tr key={row.date.toISOString()} className={isExc ? 'is-exception' : undefined}>
                    <td className="num">{fmtDate(row.date)}</td>
                    <td className="r num">{fmt(row.value, d)}</td>
                    <td className="r num">{row.driver}</td>
                    <td>{isExc ? 'Exception' : over ? 'Over limit' : 'Within limit'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Exception */}
      <section className="story-exception wrap" aria-labelledby="exception-title">
        <div className="story-exception-card">
          <h2 id="exception-title" className="story-h2 story-h2--sm">
            <span className="num">{fmtDate(f.exception.date, true)}</span>, {fmt(f.exception.value, d)} {def.unit}: the day furthest from normal.
          </h2>
          <p>
            {f.exception.note ? `Logged event: ${f.exception.note}. ` : 'No event was logged for this day. '}
            {exceptionMatters
              ? `Leave it out and the change is ${signed(f.changePctWithout)} instead of ${signed(f.changePct)}.`
              : `Leaving it out barely moves the result (${signed(f.changePctWithout)} instead of ${signed(f.changePct)}), so the trend doesn’t depend on it.`}
          </p>
        </div>
      </section>

      {/* Alternative */}
      <section className="story-compare wrap" aria-labelledby="compare-title">
        <h2 id="compare-title" className="story-h2 story-h2--sm">Same window, same scale: {alt.def.name}.</h2>
        <div className="story-compare-grid">
          <figure>
            <Chart days={f.days} def={def} exception={f.exception} yRange={def.unit === alt.def.unit ? sharedRange : undefined} height={180} title={`${def.name}, ${win} days`} />
            <figcaption><strong>{def.name}</strong> <span className="num">{signed(f.changePct)}</span></figcaption>
          </figure>
          <figure>
            <Chart days={alt.days} def={alt.def} exception={alt.exception} yRange={def.unit === alt.def.unit ? sharedRange : undefined} height={180} title={`${alt.def.name}, ${win} days`} />
            <figcaption><strong>{alt.def.name}</strong> <span className="num">{signed(alt.changePct)}</span></figcaption>
          </figure>
        </div>
      </section>

      {/* Consequence */}
      <section className="story-next wrap" aria-labelledby="next-title">
        <h2 id="next-title" className="story-h2">Turn the finding into a project.</h2>
        <ol className="story-dmaic">
          <li><strong>Define</strong><span>{def.name}, {def.site.toLowerCase()}, target under {def.threshold} {def.unit}.</span></li>
          <li><strong>Measure</strong><span>{win} days of records, {f.daysOver} over the limit.</span></li>
          <li><strong>Analyze</strong><span>Test the link to {def.driverName.toLowerCase()} with a hypothesis test.</span></li>
          <li><strong>Improve</strong><span>Try the change, then compare before and after.</span></li>
          <li><strong>Control</strong><span>Alerts when it drifts back over the limit.</span></li>
        </ol>
        <p className="story-limit">
          A correlation is a lead, not proof. SigmaSense shows the strength of the link and lets your team confirm the cause
          before acting.
        </p>
      </section>

      {/* Continue */}
      <section className="story-continue" aria-labelledby="continue-title">
        <div className="wrap story-continue-inner">
          <h2 id="continue-title" className="story-h2">Start with your own {def.name} data.</h2>
          <div className="story-continue-action">
            <Link className="ts-button ts-button--paper" to="/auth/signup">Start free trial</Link>
            <Link className="text-link" to="/product-tour">Take the product tour</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
