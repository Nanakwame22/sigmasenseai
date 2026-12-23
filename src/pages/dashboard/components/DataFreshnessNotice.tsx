import { Link } from 'react-router-dom';
import type { DataFreshness } from '../../../hooks/useDataFreshness';
import { shortDate, timeAgo } from '../../../hooks/useDataFreshness';

/**
 * Says plainly when the dashboard is showing old data, so a broken feed is
 * never mistaken for a quiet week. Hidden when everything is current or the
 * workspace has no data yet (the getting-started checklist covers that).
 */
export default function DataFreshnessNotice({ freshness }: { freshness: DataFreshness | null }) {
  if (!freshness || freshness.metrics_with_data === 0 || freshness.stale_count === 0) return null;

  const all = freshness.stale_count === freshness.metrics_with_data;
  const newest = freshness.newest_at;
  const examples = freshness.stale_examples
    .map((e) => `${e.name} (last ${shortDate(e.last_at)})`)
    .join(', ');

  return (
    <section
      role="status"
      aria-label="Data freshness"
      className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border px-5 py-4 ${
        all ? 'border-amber-300 bg-amber-50' : 'border-amber-200 bg-amber-50/60'
      }`}
    >
      <i aria-hidden="true" className="ri-time-line text-amber-700 text-xl hidden sm:block"></i>
      <div className="flex-1 min-w-0 text-sm text-amber-950">
        {all ? (
          <>
            <p className="font-semibold">Your data has stopped updating.</p>
            <p className="mt-0.5 text-amber-900/90">
              {newest
                ? `The newest reading is from ${shortDate(newest)} (${timeAgo(newest)}), so the numbers below show that date, not today. Alerts and CPI checks only run on current data.`
                : 'None of your metrics have recent readings.'}
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">
              {freshness.stale_count} of {freshness.metrics_with_data} metrics are overdue for new data.
            </p>
            <p className="mt-0.5 text-amber-900/90 [overflow-wrap:anywhere]">
              {examples}
              {freshness.stale_count > freshness.stale_examples.length ? ' and more' : ''}. Their numbers below are out of date.
            </p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
        <Link
          to="/dashboard/metrics?filter=stale"
          className="h-10 px-4 inline-flex items-center rounded-full border border-amber-300 bg-white text-sm font-semibold text-amber-950 hover:bg-amber-100 transition-colors whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
        >
          See which metrics
        </Link>
        <Link
          to="/dashboard/data-integration"
          className="h-10 px-4 inline-flex items-center rounded-full bg-[#0B1F29] text-sm font-semibold text-white hover:bg-[#143340] transition-colors whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
        >
          Check data sources
        </Link>
      </div>
    </section>
  );
}
