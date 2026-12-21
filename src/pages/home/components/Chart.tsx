import type { Day, KpiDef } from '../sample';
import { fmtDate } from '../sample';

interface Props {
  days: Day[];
  def: KpiDef;
  exception?: Day;
  width?: number;
  height?: number;
  /** Inline sparkline: no axes, no labels. */
  spark?: boolean;
  /** Shared y-range so two charts compare at the same scale. */
  yRange?: [number, number];
  title: string;
}

/** Line chart with control limit and the exception day marked. Path changes animate. */
export default function Chart({ days, def, exception, width = 640, height = 220, spark, yRange, title }: Props) {
  const padL = spark ? 2 : 44, padR = spark ? 2 : 12, padT = spark ? 3 : 14, padB = spark ? 3 : 26;
  const vals = days.map(d => d.value);
  const lo = yRange ? yRange[0] : Math.min(...vals, def.threshold) * 0.92;
  const hi = yRange ? yRange[1] : Math.max(...vals, def.threshold) * 1.06;
  const x = (i: number) => padL + (i / Math.max(days.length - 1, 1)) * (width - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo || 1)) * (height - padT - padB);
  const d = days.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${d} L${x(days.length - 1).toFixed(1)},${height - padB} L${x(0).toFixed(1)},${height - padB} Z`;
  const ei = exception ? days.indexOf(exception) : -1;
  const ticks = spark ? [] : [lo, (lo + hi) / 2, hi].map(v => Math.round(v * (def.decimals ? 10 : 1)) / (def.decimals ? 10 : 1));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="chart" preserveAspectRatio="none"
      style={{ width: '100%', height: spark ? '100%' : 'auto', display: 'block', overflow: 'visible' }}>
      {!spark && ticks.map(t => (
        <g key={t}>
          <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
          <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)" className="num">{t}</text>
        </g>
      ))}
      {!spark && (
        <>
          <line x1={padL} x2={width - padR} y1={y(def.threshold)} y2={y(def.threshold)} stroke="var(--ink-2)" strokeWidth="1" strokeDasharray="4 4" />
          <text x={width - padR} y={y(def.threshold) - 6} textAnchor="end" fontSize="11" fill="var(--ink-2)">
            Limit {def.threshold} {def.unit}
          </text>
          <text x={padL} y={height - 6} fontSize="11" fill="var(--ink-3)">{fmtDate(days[0].date)}</text>
          <text x={width - padR} y={height - 6} textAnchor="end" fontSize="11" fill="var(--ink-3)">{fmtDate(days[days.length - 1].date)}</text>
        </>
      )}
      <path d={area} fill="var(--data)" opacity={spark ? 0.1 : 0.07} className="chart-anim" />
      <path d={d} fill="none" stroke="var(--data)" strokeWidth={spark ? 2.2 : 2} strokeLinejoin="round" strokeLinecap="round"
        vectorEffect="non-scaling-stroke" className="chart-anim" />
      {ei >= 0 && (
        <circle cx={x(ei)} cy={y(days[ei].value)} r={spark ? 3.2 : 5} fill="var(--signal)" stroke="var(--paper-50)" strokeWidth="2"
          vectorEffect="non-scaling-stroke" className="chart-anim" />
      )}
    </svg>
  );
}
