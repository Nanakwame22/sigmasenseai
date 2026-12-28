import type { Scenario } from './scenarios';

const W = 320;
const H = 150;
const PAD = { top: 14, right: 82, bottom: 14, left: 8 };

const fmt = (v: number, unit: string) => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;

/**
 * Small line chart of a scenario's metric: readings so far (solid), where the
 * trend is heading (dashed), the target and the limit. Illustrative only.
 */
export default function TrendSketch({ metric }: { metric: Scenario['metric'] }) {
  const all = [...metric.values, ...(metric.projected ?? []), metric.target, metric.limit];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const span = hi - lo || 1;
  const min = lo - span * 0.12;
  const max = hi + span * 0.12;
  const count = metric.values.length + (metric.projected?.length ?? 0);
  const x = (i: number) => PAD.left + (i / (count - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * (H - PAD.top - PAD.bottom);

  const actual = metric.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const lastIdx = metric.values.length - 1;
  const projected = metric.projected?.length
    ? [metric.values[lastIdx], ...metric.projected].map((v, i) => `${x(lastIdx + i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
    : null;
  const last = metric.values[lastIdx];

  const label =
    `${metric.name}: ${metric.period.toLowerCase()} readings from ${fmt(metric.values[0], metric.unit)} to ${fmt(last, metric.unit)}` +
    `${metric.projected?.length ? `, heading for ${fmt(metric.projected[metric.projected.length - 1], metric.unit)}` : ''}.` +
    ` Target ${fmt(metric.target, metric.unit)}, ${metric.limitSide} limit ${fmt(metric.limit, metric.unit)}.`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label}>
      {/* Limit and target */}
      <line x1={PAD.left} x2={W - PAD.right} y1={y(metric.limit)} y2={y(metric.limit)} stroke="#F43F5E" strokeWidth="1.25" strokeDasharray="4 4" />
      <text x={W - PAD.right + 6} y={y(metric.limit) + 4} fontSize="11" fill="#E11D48" fontWeight="600">
        Limit {fmt(metric.limit, metric.unit)}
      </text>
      <line x1={PAD.left} x2={W - PAD.right} y1={y(metric.target)} y2={y(metric.target)} stroke="#0D9488" strokeWidth="1.25" strokeDasharray="2 4" />
      <text x={W - PAD.right + 6} y={y(metric.target) + 4} fontSize="11" fill="#0F766E" fontWeight="600">
        Target {fmt(metric.target, metric.unit)}
      </text>

      {/* Readings and projection */}
      {projected && <polyline points={projected} fill="none" stroke="#0891B2" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" opacity="0.7" />}
      <polyline points={actual} fill="none" stroke="#0891B2" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {metric.values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === lastIdx ? 4.5 : 2.5} fill={i === lastIdx ? '#0891B2' : '#fff'} stroke="#0891B2" strokeWidth="1.5" />
      ))}
    </svg>
  );
}
