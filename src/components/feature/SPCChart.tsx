import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, Tooltip, XAxis, YAxis, ResponsiveContainer, Dot } from 'recharts';
import {
  NELSON_RULES, cChart, imrLimits, nelsonRules, npChart, pChart, uChart, xbarRLimits,
  type RuleViolation,
} from '../../services/sixSigma';

type ChartType = 'i-mr' | 'xbar-r' | 'p' | 'np' | 'c' | 'u';

interface Props {
  points: Array<{ value: number; timestamp: string }>;
  unit?: string;
}

const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(4));

function Chart({
  data, center, ucl, lcl, sigma, violations, label,
}: {
  data: Array<{ i: number; value: number; ucl?: number; lcl?: number; when?: string }>;
  center: number; ucl: number | null; lcl: number | null; sigma: number | null;
  violations: Set<number>; label: string;
}) {
  const ys = data.map((d) => d.value).concat([center], ucl !== null ? [ucl] : [], lcl !== null ? [lcl] : []);
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 1;
  const domain: [number, number] = [Math.min(...ys) - pad, Math.max(...ys) + pad];
  const varying = data.some((d) => d.ucl !== undefined);
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 10, right: 56, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" />
        <XAxis dataKey="i" stroke="#94a3b8" fontSize={11} />
        <YAxis domain={domain} stroke="#94a3b8" fontSize={11} tickFormatter={(v) => fmt(Number(v))} width={64} />
        {sigma !== null && sigma > 0 && (
          <>
            <ReferenceArea y1={center - sigma} y2={center + sigma} fill="#14b8a6" fillOpacity={0.05} />
            <ReferenceArea y1={center + sigma} y2={center + 2 * sigma} fill="#f59e0b" fillOpacity={0.04} />
            <ReferenceArea y1={center - 2 * sigma} y2={center - sigma} fill="#f59e0b" fillOpacity={0.04} />
          </>
        )}
        <ReferenceLine y={center} stroke="#0e7490" strokeWidth={1.5} label={{ value: `CL ${fmt(center)}`, position: 'right', fill: '#0e7490', fontSize: 11 }} />
        {!varying && ucl !== null && <ReferenceLine y={ucl} stroke="#dc2626" strokeDasharray="6 4" label={{ value: `UCL ${fmt(ucl)}`, position: 'right', fill: '#dc2626', fontSize: 11 }} />}
        {!varying && lcl !== null && <ReferenceLine y={lcl} stroke="#dc2626" strokeDasharray="6 4" label={{ value: `LCL ${fmt(lcl)}`, position: 'right', fill: '#dc2626', fontSize: 11 }} />}
        {varying && <Line dataKey="ucl" stroke="#dc2626" strokeDasharray="6 4" dot={false} type="stepAfter" isAnimationActive={false} />}
        {varying && <Line dataKey="lcl" stroke="#dc2626" strokeDasharray="6 4" dot={false} type="stepAfter" isAnimationActive={false} />}
        <Tooltip
          formatter={(v: number) => [fmt(v), label]}
          labelFormatter={(i, payload) => `Point ${i}${payload?.[0]?.payload?.when ? ` · ${new Date(payload[0].payload.when).toLocaleString()}` : ''}`}
          contentStyle={{ borderRadius: 8, fontSize: 12 }}
        />
        <Line
          dataKey="value"
          stroke="#475569"
          strokeWidth={1.5}
          isAnimationActive={false}
          dot={(props: { cx?: number; cy?: number; index?: number }) => {
            const bad = props.index !== undefined && violations.has(props.index);
            return <Dot key={props.index} cx={props.cx} cy={props.cy} r={bad ? 5 : 3} fill={bad ? '#dc2626' : '#0e7490'} stroke="white" strokeWidth={1} />;
          }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

function RulesTable({ violations }: { violations: RuleViolation[] }) {
  const byRule = new Map<number, number[]>();
  violations.forEach((v) => byRule.set(v.rule, [...(byRule.get(v.rule) ?? []), v.index + 1]));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
      {Object.entries(NELSON_RULES).map(([k, desc]) => {
        const hits = byRule.get(Number(k)) ?? [];
        return (
          <div key={k} className={`p-3 rounded-xl border ${hits.length ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-slate-900">Rule {k}</span>
              <span className={`w-2 h-2 rounded-full ${hits.length ? 'bg-rose-500' : 'bg-emerald-500'}`} aria-hidden="true"></span>
            </div>
            <div className="text-xs text-slate-600 mb-1.5">{desc}</div>
            <div className="text-sm font-semibold text-slate-900">
              {hits.length ? `${hits.length} signal${hits.length === 1 ? '' : 's'} · point${hits.length === 1 ? '' : 's'} ${hits.slice(0, 4).join(', ')}${hits.length > 4 ? '…' : ''}` : 'No signals'}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Control charts with real limits and the eight Nelson run rules. */
export default function SPCChart({ points, unit }: Props) {
  const [type, setType] = useState<ChartType>('i-mr');
  const [subgroupSize, setSubgroupSize] = useState(5);
  const [attrText, setAttrText] = useState('');
  const [constantN, setConstantN] = useState(100);

  const values = useMemo(() => points.map((p) => p.value), [points]);

  const result = useMemo(() => {
    try {
      if (type === 'i-mr') {
        const l = imrLimits(values);
        const v = nelsonRules(values, l.center, l.sigmaWithin);
        return {
          main: { data: values.map((value, i) => ({ i: i + 1, value, when: points[i]?.timestamp })), center: l.center, ucl: l.ucl, lcl: l.lcl, sigma: l.sigmaWithin, label: 'Value' },
          second: { data: l.movingRanges.map((value, i) => ({ i: i + 2, value })), center: l.mrBar, ucl: l.mrUcl, lcl: 0, sigma: null, label: 'Moving range' },
          secondTitle: 'Moving range',
          violations: v,
          note: `σ within = MR̄ / 1.128 = ${fmt(l.sigmaWithin)}${unit ? ` ${unit}` : ''}`,
        };
      }
      if (type === 'xbar-r') {
        const groups: number[][] = [];
        for (let i = 0; i + subgroupSize <= values.length; i += subgroupSize) groups.push(values.slice(i, i + subgroupSize));
        const l = xbarRLimits(groups);
        const sigmaXbar = l.sigmaWithin / Math.sqrt(l.n);
        const v = nelsonRules(l.subgroupMeans, l.grandMean, sigmaXbar);
        return {
          main: { data: l.subgroupMeans.map((value, i) => ({ i: i + 1, value })), center: l.grandMean, ucl: l.xbarUcl, lcl: l.xbarLcl, sigma: sigmaXbar, label: 'Subgroup mean' },
          second: { data: l.subgroupRanges.map((value, i) => ({ i: i + 1, value })), center: l.rBar, ucl: l.rUcl, lcl: l.rLcl, sigma: null, label: 'Range' },
          secondTitle: 'Range',
          violations: v,
          note: `${groups.length} consecutive subgroups of ${l.n} readings (${values.length - groups.length * l.n} trailing readings not used)`,
        };
      }
      // Attribute charts from pasted counts.
      const lines = attrText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((l) => /\d/.test(l.split(/[,\t;]/)[0]));
      const counts = lines.map((l) => Number(l.split(/[,\t;]/)[0]));
      const sizes = lines.map((l) => Number(l.split(/[,\t;]/)[1]));
      if (counts.some((c) => !Number.isFinite(c))) throw new Error('Each line must start with a number.');
      const lim = type === 'p' ? pChart(counts, sizes) : type === 'u' ? uChart(counts, sizes) : type === 'np' ? npChart(counts, constantN) : cChart(counts);
      const signals = lim.points.map((p, i) => (p.outOfControl ? { rule: 1, index: i, description: NELSON_RULES[1] } : null)).filter(Boolean) as RuleViolation[];
      const constant = type === 'np' || type === 'c';
      return {
        main: {
          data: lim.points.map((p, i) => ({ i: i + 1, value: p.value, ...(constant ? {} : { ucl: p.ucl, lcl: p.lcl }) })),
          center: lim.center,
          ucl: constant ? lim.points[0].ucl : null,
          lcl: constant ? lim.points[0].lcl : null,
          sigma: null,
          label: type === 'p' ? 'Proportion' : type === 'u' ? 'Defects per unit' : type === 'np' ? 'Defectives' : 'Defects',
        },
        second: null,
        secondTitle: '',
        violations: signals,
        note: type === 'p' || type === 'u' ? 'Limits vary with each sample size.' : '',
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [type, values, points, subgroupSize, attrText, constantN, unit]);

  const isAttribute = type === 'p' || type === 'np' || type === 'c' || type === 'u';
  const violationIdx = new Set(('violations' in result && result.violations ? result.violations : []).map((v) => v.index));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="text-sm text-slate-600" htmlFor="spc-type">Chart</label>
        <select
          id="spc-type"
          value={type}
          onChange={(e) => setType(e.target.value as ChartType)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-600"
        >
          <option value="i-mr">I-MR (individual readings)</option>
          <option value="xbar-r">X̄-R (subgroups)</option>
          <option value="p">p chart (proportion defective)</option>
          <option value="np">np chart (number defective)</option>
          <option value="c">c chart (defects)</option>
          <option value="u">u chart (defects per unit)</option>
        </select>
        {type === 'xbar-r' && (
          <>
            <label className="text-sm text-slate-600" htmlFor="spc-n">Subgroup size</label>
            <select id="spc-n" value={subgroupSize} onChange={(e) => setSubgroupSize(Number(e.target.value))} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm">
              {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </>
        )}
        {type === 'np' && (
          <>
            <label className="text-sm text-slate-600" htmlFor="spc-cn">Sample size</label>
            <input id="spc-cn" type="number" min={1} value={constantN} onChange={(e) => setConstantN(Number(e.target.value))} className="w-24 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm" />
          </>
        )}
      </div>

      {isAttribute && (
        <div className="mb-4">
          <p className="text-sm text-slate-600 mb-2">
            Attribute charts need counts, which metric readings don't have. Paste one sample per line:{' '}
            <span className="font-mono text-xs bg-slate-100 px-1 rounded">
              {type === 'p' ? 'defectives, sample size' : type === 'u' ? 'defects, units inspected' : type === 'np' ? 'defectives' : 'defects'}
            </span>
          </p>
          <textarea
            value={attrText}
            onChange={(e) => setAttrText(e.target.value)}
            rows={5}
            spellCheck={false}
            aria-label="Attribute chart data"
            placeholder={type === 'p' || type === 'u' ? '4, 120\n7, 115\n3, 130' : '4\n7\n3'}
            className="w-full font-mono text-xs border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-cyan-600 focus:border-transparent"
          />
        </div>
      )}

      {'error' in result ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-sm text-slate-600">
          {isAttribute && !attrText.trim() ? 'Paste counts above to draw the chart.' : result.error}
        </div>
      ) : (
        <>
          <Chart {...result.main} violations={violationIdx} />
          {result.second && (
            <div className="mt-2">
              <p className="text-xs font-medium text-slate-500 mb-1">{result.secondTitle}</p>
              <Chart {...result.second} violations={new Set()} />
            </div>
          )}
          {result.note && <p className="text-xs text-slate-500 mt-2">{result.note}</p>}
          {isAttribute ? (
            <p className="text-sm text-slate-700 mt-3">
              {result.violations.length ? `${result.violations.length} sample(s) outside the control limits: ${result.violations.map((v) => v.index + 1).join(', ')}.` : 'All samples are inside the control limits.'}
            </p>
          ) : (
            <RulesTable violations={result.violations} />
          )}
        </>
      )}
    </div>
  );
}
