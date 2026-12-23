// "Explain with AI" panel for an alert. Shows a saved explanation straight
// away when there is one; otherwise asks the server to write one.
import { useEffect, useState } from 'react';
import { explainAlert, AiError, type AlertExplanation } from '../../services/aiAssist';

const CONFIDENCE: Record<string, string> = {
  high: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function AlertAIExplanation({ alertId, savedExplanation, savedAt }: {
  alertId: string;
  savedExplanation?: AlertExplanation | null;
  savedAt?: string | null;
}) {
  const [explanation, setExplanation] = useState<AlertExplanation | null>(savedExplanation ?? null);
  const [explainedAt, setExplainedAt] = useState<string | null>(savedAt ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setExplanation(savedExplanation ?? null);
    setExplainedAt(savedAt ?? null);
    setError(null);
  }, [alertId, savedExplanation, savedAt]);

  const run = async (refresh: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const res = await explainAlert(alertId, refresh);
      setExplanation(res.explanation);
      setExplainedAt(res.explained_at ?? new Date().toISOString());
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Could not explain this alert.');
    } finally {
      setLoading(false);
    }
  };

  if (!explanation) {
    return (
      <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Explain this alert</p>
            <p className="text-xs text-slate-600">AI reads the metric's recent readings and related metrics, then says what happened and what to check.</p>
          </div>
          <button
            type="button"
            onClick={() => run(false)}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <i aria-hidden="true" className={loading ? 'ri-loader-4-line animate-spin' : 'ri-sparkling-2-line'}></i>
            {loading ? 'Reading the data…' : 'Explain with AI'}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <section aria-label="AI explanation" className="rounded-xl border border-cyan-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-800">
          <i aria-hidden="true" className="ri-sparkling-2-line"></i> AI explanation
        </p>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${CONFIDENCE[explanation.overall_confidence] ?? CONFIDENCE.low}`}>
          {explanation.overall_confidence} confidence
        </span>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-900">{explanation.headline}</p>
      <p className="mt-1 text-sm leading-relaxed text-slate-700">{explanation.what_happened}</p>

      {explanation.likely_causes.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-500">Likely causes</p>
          <ul className="mt-1 space-y-2">
            {explanation.likely_causes.map((c, i) => (
              <li key={i} className="rounded-lg bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">{c.cause}</span>
                  <span className={`rounded-full border px-1.5 py-px text-[11px] ${CONFIDENCE[c.confidence] ?? CONFIDENCE.low}`}>{c.confidence}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{c.evidence}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {explanation.what_to_check.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-500">What to check first</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {explanation.what_to_check.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
      )}

      {explanation.data_note && <p className="mt-3 text-xs text-slate-500">{explanation.data_note}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
        <span>AI-generated from your data{explainedAt ? ` · ${new Date(explainedAt).toLocaleString()}` : ''}. Check before acting.</span>
        <button type="button" onClick={() => run(true)} disabled={loading} className="font-medium text-cyan-700 hover:underline disabled:opacity-60">
          {loading ? 'Updating…' : 'Explain again'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
