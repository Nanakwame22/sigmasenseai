// AIM Decision Support: what is waiting on a decision right now, ranked by
// urgency, each with the evidence behind it. Built from the organization's
// own alerts, actions, metrics, data freshness and recommendations. No costs,
// ROI or success probabilities are estimated.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { loadDecisionQueue, type DecisionItem, type DecisionKind } from '../../../services/aimImpact';
import { AIMEmptyState, AIMMetricTiles, AIMPanel, AIMSectionIntro } from './AIMSectionSystem';

const KIND: Record<DecisionKind, { label: string; icon: string; tone: string }> = {
  alert: { label: 'Open alert', icon: 'ri-alarm-warning-line', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  overdue: { label: 'Overdue action', icon: 'ri-time-line', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  stale: { label: 'Data out of date', icon: 'ri-database-2-line', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  off_target: { label: 'Off target', icon: 'ri-focus-3-line', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  recommendation: { label: 'Recommendation', icon: 'ri-lightbulb-line', tone: 'bg-teal-50 text-teal-800 border-teal-200' },
};

const FILTERS: Array<{ id: 'all' | DecisionKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'alert', label: 'Alerts' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'off_target', label: 'Off target' },
  { id: 'recommendation', label: 'Recommendations' },
];

export default function DecisionSupportSection() {
  const { organizationId } = useAuth();
  const [items, setItems] = useState<DecisionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | DecisionKind>('all');

  useEffect(() => {
    if (!organizationId) return;
    setLoading(true);
    loadDecisionQueue(organizationId)
      .then(setItems)
      .finally(() => setLoading(false));
  }, [organizationId]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    items.forEach((i) => { c[i.kind] = (c[i.kind] ?? 0) + 1; });
    return c;
  }, [items]);
  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter || (filter === 'overdue' && i.kind === 'stale'));

  if (loading) return <div className="py-20 text-center text-sm text-brand-500">Loading decisions…</div>;

  return (
    <div className="space-y-6">
      <AIMSectionIntro
        eyebrow="Decision Support"
        title="What needs a decision"
        description="Open alerts, overdue actions, metrics off target and pending recommendations, most urgent first. Each item shows what it is based on."
      />

      <AIMMetricTiles
        items={[
          { label: 'Open critical & high alerts', value: String(counts.alert ?? 0), detail: 'Grouped by title', accent: (counts.alert ?? 0) > 0 ? 'text-rose-600' : undefined },
          { label: 'Overdue actions', value: String(counts.overdue ?? 0), detail: 'Past their due date', accent: (counts.overdue ?? 0) > 0 ? 'text-amber-600' : undefined },
          { label: 'Metrics off target', value: String(counts.off_target ?? 0), detail: 'More than 10% the wrong side' },
          { label: 'Pending recommendations', value: String(counts.recommendation ?? 0), detail: 'Waiting for a yes or no' },
        ]}
      />

      <AIMPanel
        title="Decision queue"
        description="Work from the top. Most urgent: critical alerts, then overdue actions and out-of-date data, then high alerts, metrics off target and recommendations."
        icon="ri-compass-3-line"
        accentClass="from-sapphire-500 to-indigo-600"
        actions={
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${filter === f.id ? 'bg-brand-900 text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      >
        {shown.length === 0 ? (
          <AIMEmptyState
            icon="ri-checkbox-circle-line"
            title={items.length === 0 ? 'Nothing is waiting on a decision' : 'Nothing in this view'}
            description={items.length === 0 ? 'No open critical alerts, overdue actions, off-target metrics or pending recommendations.' : 'Try another filter.'}
          />
        ) : (
          <ol className="space-y-3">
            {shown.slice(0, 40).map((item) => {
              const k = KIND[item.kind];
              return (
                <li key={item.id} className="rounded-2xl border border-brand-100 bg-white p-4 md:p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${k.tone}`}>
                        <i className={k.icon}></i>{k.label}
                      </span>
                      <h3 className="mt-2 font-semibold text-brand-900">{item.title}</h3>
                      <p className="mt-1 text-sm text-brand-600">{item.detail}</p>
                      {item.evidence.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {item.evidence.map((e) => (
                            <span key={e} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs text-brand-600">{e}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    <Link to={item.link.to} className="shrink-0 rounded-full border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">
                      {item.link.label}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {shown.length > 40 && <p className="mt-3 text-xs text-brand-500">Showing the 40 most urgent of {shown.length}.</p>}
      </AIMPanel>
    </div>
  );
}
