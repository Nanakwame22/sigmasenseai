import { useState } from 'react';

interface InsightSummaryProps {
  title?: string;
  summary: string;
  driver?: string;
  guidance?: string;
  className?: string;
}

/**
 * Compact plain-language summary: the first lines show by default and the
 * rest (drivers, guidance) is one click away, so pages stay scannable.
 */
export default function InsightSummary({
  title = 'Summary',
  summary,
  driver,
  guidance,
  className = '',
}: InsightSummaryProps) {
  const [open, setOpen] = useState(false);
  const heading = /what this means in plain english|plain-english summary/i.test(title) ? 'Summary' : title;
  const hasMore = Boolean(driver || guidance) || summary.length > 180;

  return (
    <div className={`relative bg-white border border-slate-200 rounded-xl pl-5 pr-4 py-3.5 ${className}`}>
      <span aria-hidden="true" className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-cyan-600"></span>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-900 mb-1">{heading}</p>
          <div className={`text-sm text-slate-600 leading-relaxed space-y-2 ${open ? '' : 'line-clamp-2'}`}>
            <p>{summary}</p>
            {open && driver && <p>{driver}</p>}
            {open && guidance && <p>{guidance}</p>}
          </div>
        </div>
        {hasMore && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="shrink-0 text-xs font-medium text-cyan-700 hover:text-cyan-900 px-2 py-1 rounded-md hover:bg-cyan-50 cursor-pointer whitespace-nowrap"
          >
            {open ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
    </div>
  );
}
