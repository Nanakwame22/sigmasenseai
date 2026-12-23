// Regression diagnostics for the Analyze page: fits the outcome on the chosen
// drivers (ordinary least squares) and checks the model's assumptions.
// Every chart and verdict here is computed from that fit.
import { useMemo } from 'react';
import { olsRegression, pearson, type RegressionResult } from '../../../services/regression';

export type DiagnosticsTab = 'residual' | 'normality' | 'homoscedasticity' | 'vif' | 'autocorrelation' | 'outliers';

interface Series {
  name: string;
  values: number[];
}

interface Props {
  tab: string;
  outcome: Series | null;
  drivers: Series[];
}

// ── statistics helpers ──────────────────────────────────────────────────────

/** Standard normal CDF (Abramowitz & Stegun 7.1.26). */
function normalCdf(z: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Inverse standard normal CDF (Acklam's approximation). */
function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lo) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(v.length, 1);

function fmtP(p: number) {
  return p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`;
}

// ── small SVG charts ────────────────────────────────────────────────────────

const W = 560;
const H = 260;
const PAD = { l: 48, r: 16, t: 12, b: 36 };

function scale(min: number, max: number, from: number, to: number) {
  const span = max - min || 1;
  return (v: number) => from + ((v - min) / span) * (to - from);
}

function ticks(min: number, max: number) {
  return [min, (min + max) / 2, max];
}

function Scatter({
  points, xLabel, yLabel, refY, diagonal, ariaLabel,
}: {
  points: Array<{ x: number; y: number; flag?: boolean }>;
  xLabel: string;
  yLabel: string;
  refY?: number;
  diagonal?: boolean;
  ariaLabel: string;
}) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let xMin = Math.min(...xs), xMax = Math.max(...xs), yMin = Math.min(...ys), yMax = Math.max(...ys);
  if (refY !== undefined) { yMin = Math.min(yMin, refY); yMax = Math.max(yMax, refY); }
  if (diagonal) { const lo = Math.min(xMin, yMin), hi = Math.max(xMax, yMax); xMin = yMin = lo; xMax = yMax = hi; }
  const padX = (xMax - xMin) * 0.05 || 1, padY = (yMax - yMin) * 0.08 || 1;
  xMin -= padX; xMax += padX; yMin -= padY; yMax += padY;
  const sx = scale(xMin, xMax, PAD.l, W - PAD.r);
  const sy = scale(yMin, yMax, H - PAD.b, PAD.t);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={ariaLabel}>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="#f8fafc" />
      {ticks(yMin, yMax).map((t, i) => (
        <g key={`y${i}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#e2e8f0" />
          <text x={PAD.l - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{t.toFixed(1)}</text>
        </g>
      ))}
      {ticks(xMin, xMax).map((t, i) => (
        <text key={`x${i}`} x={sx(t)} y={H - PAD.b + 16} textAnchor="middle" fontSize="11" fill="#64748b">{t.toFixed(1)}</text>
      ))}
      {refY !== undefined && <line x1={PAD.l} x2={W - PAD.r} y1={sy(refY)} y2={sy(refY)} stroke="#0f766e" strokeDasharray="4 4" />}
      {diagonal && <line x1={sx(xMin)} y1={sy(yMin)} x2={sx(xMax)} y2={sy(yMax)} stroke="#0f766e" strokeDasharray="4 4" />}
      {points.map((p, i) => (
        <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={p.flag ? '#d97706' : '#0891b2'} fillOpacity={0.75} />
      ))}
      <text x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle" fontSize="12" fill="#475569">{xLabel}</text>
      <text x={12} y={(PAD.t + H - PAD.b) / 2} textAnchor="middle" fontSize="12" fill="#475569" transform={`rotate(-90 12 ${(PAD.t + H - PAD.b) / 2})`}>{yLabel}</text>
    </svg>
  );
}

function Bars({
  values, labels, threshold, band, xLabel, yLabel, ariaLabel,
}: {
  values: number[];
  labels: string[];
  threshold?: number;
  band?: number;
  xLabel: string;
  yLabel: string;
  ariaLabel: string;
}) {
  const maxAbs = Math.max(...values.map(Math.abs), threshold ?? 0, band ?? 0) * 1.1 || 1;
  const hasNeg = values.some((v) => v < 0) || band !== undefined;
  const yMin = hasNeg ? -maxAbs : 0;
  const sy = scale(yMin, maxAbs, H - PAD.b, PAD.t);
  const slot = (W - PAD.l - PAD.r) / values.length;
  const showEvery = Math.ceil(values.length / 15);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={ariaLabel}>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="#f8fafc" />
      {ticks(yMin, maxAbs).map((t, i) => (
        <g key={i}>
          <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#e2e8f0" />
          <text x={PAD.l - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{t.toFixed(2)}</text>
        </g>
      ))}
      {band !== undefined && (
        <rect x={PAD.l} y={sy(band)} width={W - PAD.l - PAD.r} height={sy(-band) - sy(band)} fill="#ccfbf1" fillOpacity={0.6} />
      )}
      {values.map((v, i) => {
        const over = threshold !== undefined ? v > threshold : band !== undefined ? Math.abs(v) > band : false;
        const y0 = sy(0), y1 = sy(v);
        return (
          <g key={i}>
            <rect x={PAD.l + i * slot + slot * 0.15} y={Math.min(y0, y1)} width={slot * 0.7} height={Math.max(1, Math.abs(y1 - y0))} fill={over ? '#d97706' : '#0891b2'} rx={2}>
              <title>{`${labels[i]}: ${v.toFixed(3)}`}</title>
            </rect>
            {i % showEvery === 0 && (
              <text x={PAD.l + i * slot + slot / 2} y={H - PAD.b + 16} textAnchor="middle" fontSize="11" fill="#64748b">{labels[i]}</text>
            )}
          </g>
        );
      })}
      {threshold !== undefined && <line x1={PAD.l} x2={W - PAD.r} y1={sy(threshold)} y2={sy(threshold)} stroke="#b45309" strokeDasharray="4 4" />}
      <text x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle" fontSize="12" fill="#475569">{xLabel}</text>
      <text x={12} y={(PAD.t + H - PAD.b) / 2} textAnchor="middle" fontSize="12" fill="#475569" transform={`rotate(-90 12 ${(PAD.t + H - PAD.b) / 2})`}>{yLabel}</text>
    </svg>
  );
}

function Verdict({ ok, title, children }: { ok: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className={`flex items-start gap-3 p-4 rounded-xl border ${ok ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
      <i className={`${ok ? 'ri-checkbox-circle-fill text-emerald-600' : 'ri-error-warning-fill text-amber-600'} text-xl mt-0.5`}></i>
      <div>
        <p className={`font-semibold mb-1 ${ok ? 'text-emerald-900' : 'text-amber-900'}`}>{title}</p>
        <p className={`text-sm ${ok ? 'text-emerald-800' : 'text-amber-800'}`}>{children}</p>
      </div>
    </div>
  );
}

function ChartFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>
  );
}

// ── component ───────────────────────────────────────────────────────────────

export default function RegressionDiagnostics({ tab, outcome, drivers }: Props) {
  // Drivers that never change in the window cannot be fitted; leave them out
  // (and say so) rather than blocking every check.
  const { fit, used, dropped } = useMemo(() => {
    if (!outcome || drivers.length === 0) {
      return { fit: { error: 'Choose an outcome and at least one driver to run the diagnostics.' } as const, used: [] as Series[], dropped: [] as string[] };
    }
    const n = Math.min(outcome.values.length, ...drivers.map((d) => d.values.length));
    const varies = (v: number[]) => v.some((x) => x !== v[0]);
    const usable = drivers.filter((d) => varies(d.values.slice(-n)));
    const skipped = drivers.filter((d) => !usable.includes(d)).map((d) => d.name);
    if (usable.length === 0) {
      return { fit: { error: `None of the selected drivers change over the last ${n} readings (${skipped.join(', ')}), so there is nothing to fit. Pick a driver that varies.` } as const, used: usable, dropped: skipped };
    }
    const y = outcome.values.slice(-n);
    return {
      fit: olsRegression(y, usable.map((d) => d.values.slice(-n)), usable.map((d) => d.name)),
      used: usable,
      dropped: skipped,
    };
  }, [outcome, drivers]);

  if ('error' in fit) {
    return (
      <div className="h-64 rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-center px-6">
        <div>
          <i className="ri-bar-chart-box-line text-5xl text-slate-300"></i>
          <p className="mt-3 text-sm text-slate-600">{fit.error}</p>
        </div>
      </div>
    );
  }

  const r: RegressionResult = fit;
  const n = r.n;
  const p = r.predictors + 1;
  const s = r.residualStandardError;
  const weakModel = r.fPValue >= 0.05;
  const header = (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Model: {outcome!.name} on {used.map((d) => d.name).join(', ')} · {n} readings (oldest to newest) · R² {r.rSquared.toFixed(2)} · adjusted R² {r.adjustedRSquared.toFixed(2)} · F-test {fmtP(r.fPValue)}
        {dropped.length > 0 && <span className="block text-amber-700">Left out because they do not change in this period: {dropped.join(', ')}.</span>}
      </p>
      {weakModel && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <strong>These drivers explain little of {outcome!.name}</strong> ({(Math.max(0, r.rSquared) * 100).toFixed(0)}% of its variation, {fmtP(r.fPValue)}). The checks below describe the fit, but the model is not yet a reliable guide to what moves the outcome. Try other drivers or more history.
        </p>
      )}
    </div>
  );

  if (tab === 'residual') {
    // Curvature check: mean residual in the low / middle / high thirds of fitted values.
    const order = r.fitted.map((f, i) => ({ f, e: r.residuals[i] })).sort((a, b) => a.f - b.f);
    const third = Math.max(1, Math.floor(n / 3));
    const groups = [order.slice(0, third), order.slice(third, n - third), order.slice(n - third)].map((g) => mean(g.map((o) => o.e)));
    const worst = Math.max(...groups.map(Math.abs));
    const ok = worst < 0.5 * s;
    return (
      <div className="space-y-4">
        {header}
        <ChartFrame>
          <Scatter points={r.fitted.map((f, i) => ({ x: f, y: r.residuals[i] }))} xLabel="Fitted value" yLabel="Residual" refY={0} ariaLabel="Residuals plotted against fitted values" />
        </ChartFrame>
        <Verdict ok={ok} title={ok ? 'No clear pattern in the residuals' : 'The residuals bend'}>
          {ok
            ? `Errors scatter around zero across the range of fitted values (largest average offset ${worst.toFixed(2)}, typical error ${s.toFixed(2)}), so a straight-line form is reasonable${weakModel ? ', even though the drivers explain little' : ''}.`
            : `Errors average ${groups.map((g) => (g >= 0 ? '+' : '') + g.toFixed(2)).join(' / ')} in the low, middle and high ranges, against a typical error of ${s.toFixed(2)}. The relationship may not be a straight line; consider a transformed or additional driver.`}
        </Verdict>
      </div>
    );
  }

  if (tab === 'normality') {
    const std = r.residuals.map((e) => e / (s || 1));
    const sorted = [...std].sort((a, b) => a - b);
    const qq = sorted.map((v, i) => ({ x: normalQuantile((i + 0.5) / n), y: v }));
    const m = mean(r.residuals);
    const m2 = mean(r.residuals.map((e) => (e - m) ** 2));
    const skew = m2 > 0 ? mean(r.residuals.map((e) => (e - m) ** 3)) / m2 ** 1.5 : 0;
    const kurt = m2 > 0 ? mean(r.residuals.map((e) => (e - m) ** 4)) / m2 ** 2 : 3;
    const jb = (n / 6) * (skew * skew + ((kurt - 3) ** 2) / 4);
    const pJb = Math.exp(-jb / 2); // chi-squared, 2 degrees of freedom
    const ok = pJb >= 0.05;
    return (
      <div className="space-y-4">
        {header}
        <ChartFrame>
          <Scatter points={qq} xLabel="Expected (normal) quantile" yLabel="Standardized residual" diagonal ariaLabel="Normal Q-Q plot of the residuals" />
        </ChartFrame>
        <Verdict ok={ok} title={ok ? 'Residuals look roughly normal' : 'Residuals are not normal'}>
          {`Jarque–Bera test: skewness ${skew.toFixed(2)}, kurtosis ${kurt.toFixed(2)}, ${fmtP(pJb)}. `}
          {ok
            ? 'Points follow the diagonal closely enough that the p-values and confidence intervals can be read as usual.'
            : 'Points drift off the diagonal, so treat p-values and confidence intervals as rough, especially with few readings.'}
          {n < 20 ? ` With only ${n} readings this test has little power.` : ''}
        </Verdict>
      </div>
    );
  }

  if (tab === 'homoscedasticity') {
    // Breusch–Pagan (studentized): regress squared residuals on fitted values, LM = n·R².
    const e2 = r.residuals.map((e) => e * e);
    const rho = pearson(r.fitted, e2);
    const lm = n * rho * rho;
    const pBp = 2 * (1 - normalCdf(Math.sqrt(lm))); // chi-squared, 1 degree of freedom
    const ok = pBp >= 0.05;
    return (
      <div className="space-y-4">
        {header}
        <ChartFrame>
          <Scatter points={r.fitted.map((f, i) => ({ x: f, y: Math.sqrt(Math.abs(r.residuals[i] / (s || 1))) }))} xLabel="Fitted value" yLabel="√|standardized residual|" ariaLabel="Scale-location plot" />
        </ChartFrame>
        <Verdict ok={ok} title={ok ? 'Error size stays steady' : 'Error size changes with the level'}>
          {`Breusch–Pagan test: ${fmtP(pBp)}. `}
          {ok
            ? 'The spread of errors does not grow or shrink with the fitted value, so the standard errors are trustworthy.'
            : `Errors get ${rho > 0 ? 'larger' : 'smaller'} as the fitted value rises, so standard errors and p-values may be off. A log transform of the outcome often helps.`}
        </Verdict>
      </div>
    );
  }

  if (tab === 'vif') {
    const names = used.map((d) => d.name);
    const cols = used.map((d) => d.values.slice(-n));
    const matrix = cols.map((a) => cols.map((b) => pearson(a, b)));
    const vifs = r.coefficients.slice(1).map((c) => c.vif);
    const maxVif = Math.max(...vifs.map((v) => v ?? 1));
    const ok = maxVif < 5;
    const cell = (v: number) => {
      const a = Math.min(1, Math.abs(v));
      return v >= 0 ? `rgba(8,145,178,${0.12 + a * 0.75})` : `rgba(217,119,6,${0.12 + a * 0.75})`;
    };
    return (
      <div className="space-y-4">
        {header}
        {names.length < 2 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
            Variance inflation needs at least two drivers. Add another driver above to check whether they overlap.
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <table className="border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th />
                  {names.map((nm) => <th key={nm} className="px-1 pb-1 font-medium text-slate-600 text-left max-w-[7rem] truncate" title={nm}>{nm}</th>)}
                  <th className="px-2 pb-1 font-semibold text-slate-700">VIF</th>
                </tr>
              </thead>
              <tbody>
                {names.map((rowName, i) => (
                  <tr key={rowName}>
                    <th className="pr-2 text-right font-medium text-slate-600 whitespace-nowrap max-w-[10rem] truncate" title={rowName}>{rowName}</th>
                    {matrix[i].map((v, j) => (
                      <td key={j} className="h-12 w-16 rounded text-center font-mono" style={{ background: cell(v), color: Math.abs(v) > 0.6 ? '#fff' : '#0f172a' }} title={`${rowName} vs ${names[j]}: r = ${v.toFixed(2)}`}>
                        {v.toFixed(2)}
                      </td>
                    ))}
                    <td className={`px-2 text-center font-mono font-semibold ${(vifs[i] ?? 1) >= 5 ? 'text-amber-700' : 'text-slate-800'}`}>
                      {vifs[i] === null ? '–' : Number.isFinite(vifs[i]!) ? vifs[i]!.toFixed(2) : '∞'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">Cells show the correlation between each pair of drivers: blue moves together, amber moves opposite. VIF above 5 means a driver is largely explained by the others.</p>
          </div>
        )}
        {names.length >= 2 && (
          <Verdict ok={ok} title={ok ? 'Drivers are independent enough' : 'Some drivers overlap heavily'}>
            {ok
              ? `The highest VIF is ${maxVif.toFixed(2)}, so each driver's coefficient can be read on its own.`
              : `The highest VIF is ${Number.isFinite(maxVif) ? maxVif.toFixed(2) : 'infinite'}. Overlapping drivers make their individual coefficients unstable; consider dropping one of each highly correlated pair.`}
          </Verdict>
        )}
      </div>
    );
  }

  if (tab === 'autocorrelation') {
    const maxLag = Math.max(1, Math.min(10, Math.floor(n / 4)));
    const m = mean(r.residuals);
    const denom = r.residuals.reduce((acc, e) => acc + (e - m) ** 2, 0) || 1;
    const acf = Array.from({ length: maxLag }, (_, k) => {
      const lag = k + 1;
      let num = 0;
      for (let i = lag; i < n; i++) num += (r.residuals[i] - m) * (r.residuals[i - lag] - m);
      return num / denom;
    });
    const band = 1.96 / Math.sqrt(n);
    const dw = r.durbinWatson;
    const ok = dw >= 1.5 && dw <= 2.5;
    return (
      <div className="space-y-4">
        {header}
        <ChartFrame>
          <Bars values={acf} labels={acf.map((_, i) => `${i + 1}`)} band={band} xLabel="Lag (readings apart)" yLabel="Autocorrelation" ariaLabel="Autocorrelation of residuals by lag" />
        </ChartFrame>
        <Verdict ok={ok} title={ok ? 'Errors are not carried over between readings' : 'Errors carry over between readings'}>
          {`Durbin–Watson ${dw.toFixed(2)} (2 means none; below 1.5 or above 2.5 is a concern). `}
          {ok
            ? 'Each reading\'s error is largely independent of the one before.'
            : dw < 1.5
              ? 'A high error tends to follow a high error, so the model is missing something that changes slowly over time (a trend or season). Standard errors will look better than they are.'
              : 'Errors alternate up and down more than chance would, which often points to over-correction or a reporting pattern.'}
          {' '}Bars outside the shaded band are significant at the 5% level.
        </Verdict>
      </div>
    );
  }

  if (tab === 'outliers') {
    const cooks = r.residuals.map((e, i) => {
      const h = Math.min(r.leverage[i], 0.9999);
      return ((e * e) / (p * s * s || 1)) * (h / ((1 - h) ** 2));
    });
    const threshold = 4 / n;
    const flagged = cooks.map((d, i) => ({ d, i })).filter((o) => o.d > threshold).sort((a, b) => b.d - a.d);
    const ok = flagged.length === 0 || flagged[0].d < 1;
    return (
      <div className="space-y-4">
        {header}
        <ChartFrame>
          <Bars values={cooks} labels={cooks.map((_, i) => `${i + 1}`)} threshold={threshold} xLabel="Reading (oldest to newest)" yLabel="Cook's distance" ariaLabel="Cook's distance for each reading" />
        </ChartFrame>
        <Verdict ok={ok} title={flagged.length === 0 ? 'No reading dominates the model' : ok ? `${flagged.length} reading${flagged.length === 1 ? '' : 's'} worth a look` : 'One reading is steering the model'}>
          {flagged.length === 0
            ? `Every reading is below the 4/n line (${threshold.toFixed(3)}), so no single point is pulling the fit.`
            : `Above the 4/n line: ${flagged.slice(0, 5).map((o) => `reading ${o.i + 1} (${o.d.toFixed(2)})`).join(', ')}${flagged.length > 5 ? ` and ${flagged.length - 5} more` : ''}. `}
          {flagged.length > 0 && (ok
            ? 'Check them for data-entry or one-off events; the model does not hinge on them.'
            : 'A distance above 1 means removing that reading would change the coefficients a lot. Check it before acting on the model.')}
        </Verdict>
      </div>
    );
  }

  return null;
}
