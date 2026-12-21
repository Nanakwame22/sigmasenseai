import { useState } from 'react';
import { Link } from 'react-router-dom';
import Chart from './Chart';
import BookDemoModal from './BookDemoModal';
import { analyze, fmt, signed } from '../sample';

const f = analyze('ed', 90);

export default function Opening() {
  const [demoOpen, setDemoOpen] = useState(false);
  return (
    <section className="opening wrap" aria-labelledby="opening-title">
      <h1 id="opening-title" className="opening-title">
        See why ED wait time{' '}
        <span className="opening-spark" aria-hidden="true">
          <Chart days={f.days} def={f.def} exception={f.exception} spark width={180} height={60} title="" />
        </span>{' '}
        went up, and what to change.
      </h1>

      <p className="opening-context">
        SigmaSense watches your hospital’s KPIs, finds the likely cause when one moves, and turns the fix into a tracked
        improvement project.
      </p>

      <figure className="opening-work" aria-label="Sample finding">
        <div className="opening-work-row">
          <span>{f.def.name}, last 90 days</span>
          <strong className="num">
            {fmt(f.start, 0)} → {fmt(f.end, 0)} {f.def.unit} <span className="opening-delta">{signed(f.changePct)}</span>
          </strong>
        </div>
        <div className="opening-work-row">
          <span>Moves with</span>
          <strong>{f.def.driverName.toLowerCase()}</strong>
        </div>
        <figcaption>Sample data</figcaption>
      </figure>

      <div className="opening-action">
        <Link className="ts-button" to="/auth/signup">Start free trial</Link>
        <button type="button" className="text-link opening-secondary" onClick={() => setDemoOpen(true)}>
          Book a demo
        </button>
      </div>

      <BookDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </section>
  );
}
