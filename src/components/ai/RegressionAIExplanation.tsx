// "Explain with AI" for the regression on the Analyze page. Uses the exact
// fit the page shows; the explanation clears when the user changes the model.
import { useEffect, useMemo, useState } from 'react';
import type { RegressionResult } from '../../services/regression';
import { explainRegression, AiError, type RegressionExplanation, type RegressionSummaryInput } from '../../services/aiAssist';

const STRENGTH: Record<string, string> = {
  strong: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  moderate: 'bg-amber-50 text-amber-700 border-amber-200',
  weak: 'bg-slate-100 text-slate-600 border-slate-200',
  'not significant': 'bg-slate-50 text-slate-500 border-slate-200',
};

const finite = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export default function RegressionAIExplanation({ outcome, fit, flatDrivers }: {
  outcome: string;
  fit: RegressionResult;
  flatDrivers: string[];
}) {
  const input: RegressionSummaryInput = useMemo(() => ({
    outcome,
    n: fit.n,
    r_squared: fit.rSquared,
    adjusted_r_squared: fit.adjustedRSquared,
    f_p_value: fit.fPValue,
    residual_standard_error: fit.residualStandardError,
    durbin_watson: fit.durbinWatson,
    drivers: fit.coefficients.slice(1).map((c) => ({
      name: c.name,
      coefficient: c.coefficient,
      standardized_beta: finite(c.standardizedBeta),
      p_value: c.pValue,
      ci95: c.ci95,
      vif: finite(c.vif),
    })),
    flat_drivers: flatDrivers,
  }), [outcome, fit, flatDrivers]);

  // A new model (different outcome, drivers or data) clears the old reading.
  const signature = `${outcome}|${input.drivers.map((d) => d.name).join(',')}|${fit.n}|${fit.rSquared.toFixed(6)}`;
  const [explanation, setExplanation] = useState<RegressionExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setExplanation(null); setError(null); }, [signature]);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await explainRegression(input);
      setExplanation(res.explanation);
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Could not explain this analysis.');
    } finally {
      setLoading(false);
    }
  };

  if (!explanation) {
    return (
      <div className="rounded-2xl border border-cyan-200 bg-cyan-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">What does this model say?</p>
            <p className="text-xs text-slate-600">AI reads the fit, each driver's effect and the diagnostics, and explains them in plain language.</p>
          </div>
          <button
            type="button"
            onClick={run}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <i aria-hidden="true" className={loading ? 'ri-loader-4-line animate-spin' : 'ri-sparkling-2-line'}></i>
            {loading ? 'Reading the model…' : 'Explain with AI'}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <section aria-label="AI explanation of the regression" className="rounded-2xl border border-cyan-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-800">
          <i aria-hidden="true" className="ri-sparkling-2-line"></i> AI explanation
        </p>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STRENGTH[explanation.overall_confidence === 'high' ? 'strong' : explanation.overall_confidence === 'medium' ? 'moderate' : 'weak']}`}>
          {explanation.overall_confidence} confidence
        </span>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-900">{explanation.headline}</p>
      <p className="mt-1 text-sm leading-relaxed text-slate-700">{explanation.summary}</p>

      {explanation.drivers.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {explanation.drivers.map((d) => (
            <li key={d.name} className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-900">{d.name}</span>
                <span className={`rounded-full border px-1.5 py-px text-[11px] ${STRENGTH[d.strength] ?? STRENGTH.weak}`}>{d.strength}</span>
              </div>
              <p className="mt-0.5 text-sm text-slate-700">{d.effect}</p>
              <p className="mt-0.5 text-xs text-slate-500">{d.evidence}</p>
            </li>
          ))}
        </ul>
      )}

      {explanation.cautions.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-500">Keep in mind</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{explanation.cautions.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      {explanation.next_steps.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-500">Next steps</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{explanation.next_steps.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
        <span>AI-generated from the model above. Check before acting.</span>
        <button type="button" onClick={run} disabled={loading} className="font-medium text-cyan-700 hover:underline disabled:opacity-60">
          {loading ? 'Updating…' : 'Explain again'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
