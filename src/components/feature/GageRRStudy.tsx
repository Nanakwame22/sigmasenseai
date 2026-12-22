import { useState } from 'react';
import { gageRR, parseGageRows, type GageRRResult } from '../../services/sixSigma';

interface Props {
  onResult: (result: GageRRResult) => void;
}

const EXAMPLE = `Part,Operator,Measurement
1,A,10.02
1,A,10.05
1,B,10.10
1,B,10.08
2,A,9.81
2,A,9.79
2,B,9.88
2,B,9.85`;

/**
 * Crossed Gage R&R study: every operator measures every part the same number
 * of times. Paste the measurements (or load a CSV) and analyse with ANOVA.
 */
export default function GageRRStudy({ onResult }: Props) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const analyse = () => {
    setError(null);
    setSummary(null);
    try {
      const rows = parseGageRows(text);
      const result = gageRR(rows);
      setSummary(`${result.parts} parts × ${result.operators} operators × ${result.trials} trials (${rows.length} measurements)`);
      onResult(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const loadFile = async (file: File) => {
    setText(await file.text());
    setError(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h4 className="font-semibold text-slate-900 mb-1">Enter your Gage R&amp;R study</h4>
        <p className="text-sm text-slate-600 mb-4">
          Pick 5–10 parts that cover the normal range, have 2–3 operators measure each part 2–3 times in random
          order, and paste the results as <span className="font-mono text-xs bg-slate-100 px-1 rounded">Part, Operator, Measurement</span>{' '}
          — one measurement per line. Every operator must measure every part the same number of times.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={EXAMPLE}
          aria-label="Gage R&R measurements"
          className="w-full font-mono text-xs border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-cyan-600 focus:border-transparent"
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            type="button"
            onClick={analyse}
            disabled={!text.trim()}
            className="px-4 py-2 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
          >
            Analyse study
          </button>
          <label className="px-4 py-2 bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 text-sm font-semibold rounded-lg cursor-pointer">
            Load CSV
            <input type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
          </label>
          <button
            type="button"
            onClick={() => { setText(EXAMPLE); setError(null); }}
            className="px-3 py-2 text-sm text-cyan-700 hover:text-cyan-900 cursor-pointer"
          >
            Show the format
          </button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
        {summary && <p className="mt-3 text-sm text-slate-600">Analysed {summary}.</p>}
      </div>
    </div>
  );
}
