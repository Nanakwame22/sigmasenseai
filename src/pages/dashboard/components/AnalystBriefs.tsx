// Delegated analyst: members hand the AI analyst a question, once or on a
// schedule, and the written report arrives in the agent inbox.
import { useCallback, useEffect, useState } from 'react';
import { addToast } from '../../../hooks/useToast';
import { timeAgo } from '../../../hooks/useDataFreshness';
import {
  CADENCE_LABEL, createBrief, deleteBrief, loadBriefs, runBriefNow, updateBrief,
  type AnalystBrief, type BriefCadence,
} from '../../../services/agents';

const EXAMPLES = [
  'Every Monday: what changed in ED wait time last week, and why?',
  'Which metrics are furthest from target, and what is driving the gap?',
  'Did the discharge process changes in March reduce length of stay?',
];

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

interface Props {
  orgId: string;
  userId: string | null;
  canManage: boolean;
  /** The analyst agent switch: scheduled briefs only run while it is on. */
  analystOn: boolean;
  aiEnabled: boolean;
  /** Called after "Run now", so the page can refresh the inbox and activity. */
  onStarted: () => void;
}

export default function AnalystBriefs({ orgId, userId, canManage, analystOn, aiEnabled, onStarted }: Props) {
  const [briefs, setBriefs] = useState<AnalystBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState('');
  const [cadence, setCadence] = useState<BriefCadence>('once');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBriefs(await loadBriefs(orgId));
    } catch {
      addToast('Could not load analyst briefs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => { load(); }, [load]);

  const trimmed = question.trim();
  const canSubmit = trimmed.length >= 5 && trimmed.length <= 1000 && !!userId && aiEnabled && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !userId) return;
    setSaving(true);
    try {
      const id = await createBrief(orgId, userId, trimmed, cadence);
      setQuestion('');
      // One-off questions start right away; repeat briefs wait for the schedule.
      if (cadence === 'once') {
        await runBriefNow(id);
        addToast('The analyst is working on it. The report will appear in the inbox in a minute or two.', 'success');
        onStarted();
      } else {
        addToast(analystOn ? `Brief saved. The first report arrives within the hour.` : 'Brief saved. It will run once an admin switches the Delegated analyst on.', 'success');
      }
      await load();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not save the brief.', 'error');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const act = async (b: AnalystBrief, what: 'run' | 'pause' | 'resume' | 'delete') => {
    setBusy(`${b.id}:${what}`);
    try {
      if (what === 'run') {
        await runBriefNow(b.id);
        addToast('The analyst is working on it. The report will appear in the inbox shortly.', 'success');
        onStarted();
      } else if (what === 'delete') {
        await deleteBrief(b.id);
        addToast('Brief deleted. Earlier reports stay in the inbox.', 'success');
      } else {
        await updateBrief(b.id, { active: what === 'resume' });
      }
      await load();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const status = (b: AnalystBrief) => {
    if (b.last_status === 'failed') return { text: `Last run failed${b.last_error ? `: ${b.last_error}` : ''}`, tone: 'text-red-700' };
    if (b.last_status === 'skipped') return { text: b.last_error ?? 'Skipped', tone: 'text-amber-700' };
    if (!b.active) return { text: b.runs ? `Answered ${timeAgo(b.last_run_at!)}` : 'Paused', tone: 'text-gray-600' };
    if (b.cadence === 'once') return { text: b.runs ? `Answered ${timeAgo(b.last_run_at!)}` : 'Waiting to run', tone: 'text-gray-600' };
    if (!analystOn) return { text: 'Waiting: the Delegated analyst is switched off', tone: 'text-amber-700' };
    return { text: b.next_run_at ? `Next report ${fmtWhen(b.next_run_at)}` : 'Scheduled', tone: 'text-gray-600' };
  };

  return (
    <section aria-labelledby="analyst-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-50 ring-1 ring-cyan-100">
          <i aria-hidden="true" className="ri-user-search-line text-lg text-cyan-700" />
        </div>
        <div className="min-w-0">
          <h2 id="analyst-heading" className="text-lg font-semibold text-gray-900">Ask the analyst</h2>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Hand over a question and get on with your day. The analyst works through your data and files a written report in the inbox.
            Repeat briefs report on a schedule. Each report uses one AI request.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <label htmlFor="brief-question" className="block text-sm font-medium text-gray-900">Your question</label>
        <textarea
          id="brief-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder={EXAMPLES[0]}
          aria-describedby="brief-help"
          className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"
        />
        <p id="brief-help" className="text-xs text-gray-500">
          Ask about metrics, alerts or projects in this workspace. Don’t include patient details. {trimmed.length > 900 ? `${1000 - trimmed.length} characters left.` : ''}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="brief-cadence" className="block text-xs font-medium text-gray-700">How often</label>
            <select
              id="brief-cadence"
              value={cadence}
              onChange={(e) => setCadence(e.target.value as BriefCadence)}
              className="mt-1 min-h-[40px] rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"
            >
              {(Object.keys(CADENCE_LABEL) as BriefCadence[]).map((c) => <option key={c} value={c}>{c === 'once' ? 'Once, now' : CADENCE_LABEL[c]}</option>)}
            </select>
          </div>
          <button
            type="submit"
            disabled={!canSubmit}
            className="min-h-[40px] rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Handing over…' : cadence === 'once' ? 'Ask now' : 'Save brief'}
          </button>
        </div>
        {!aiEnabled && <p className="text-xs text-amber-700">AI is turned off for this organization.</p>}
        {cadence !== 'once' && !analystOn && aiEnabled && (
          <p className="text-xs text-amber-700">
            Repeat briefs run only while the Delegated analyst is switched on{canManage ? ' (see Agents).' : '. Ask an admin to switch it on.'}
          </p>
        )}
      </form>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-gray-900">Briefs</h3>
        {loading ? (
          <div className="mt-3 h-16 animate-pulse rounded-lg bg-gray-100" aria-label="Loading briefs" />
        ) : briefs.length === 0 ? (
          <div className="mt-2 text-sm text-gray-600">
            <p>No briefs yet. For example:</p>
            <ul className="mt-2 space-y-1">
              {EXAMPLES.map((ex) => (
                <li key={ex}>
                  <button type="button" onClick={() => { setQuestion(ex.replace(/^Every Monday: /, '')); if (ex.startsWith('Every Monday')) setCadence('weekly'); }}
                    className="text-left text-cyan-800 underline decoration-cyan-300 underline-offset-2 hover:text-cyan-900">
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-gray-100">
            {briefs.map((b) => {
              const mine = b.created_by === userId;
              const canEdit = mine || canManage;
              const st = status(b);
              return (
                <li key={b.id} className="py-3">
                  <p className="text-sm text-gray-900 [overflow-wrap:anywhere]">{b.question}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {CADENCE_LABEL[b.cadence]}{b.runs ? ` · ${b.runs} report${b.runs === 1 ? '' : 's'}` : ''}{mine ? '' : ' · from a teammate'}
                  </p>
                  <p className={`mt-0.5 text-xs ${st.tone}`}>{st.text}</p>
                  {canEdit && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => act(b, 'run')} disabled={busy !== null || !aiEnabled}
                        className="min-h-[32px] rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                        {busy === `${b.id}:run` ? 'Starting…' : b.runs ? 'Run again' : 'Run now'}
                      </button>
                      {b.cadence !== 'once' && (
                        <button type="button" onClick={() => act(b, b.active ? 'pause' : 'resume')} disabled={busy !== null}
                          className="min-h-[32px] rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                          {b.active ? 'Pause' : 'Resume'}
                        </button>
                      )}
                      <button type="button" onClick={() => act(b, 'delete')} disabled={busy !== null}
                        className="min-h-[32px] rounded-lg px-3 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
