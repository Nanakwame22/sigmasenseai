// Improvement project co-pilot: keeps DMAIC projects moving.
//
// The DMAIC page auto-saves while a project is open, so updated_at and even
// the stored phase only say which tab someone last looked at. The co-pilot
// judges a project by its content instead:
//
//   1. Next steps: the first phase whose essentials are missing (problem and
//      goal statements, a metric and baseline, root causes, solutions,
//      control measures) -> one notice listing exactly what is missing, filed
//      again only when that list changes.
//   2. Checks against the data: the project's metric stopped reporting, the
//      stated baseline disagrees with the readings, or the target contradicts
//      the goal statement ("reduce by 25%" from 12 but target 0).
//   3. Ready to move on: the stored phase is complete but the project still
//      sits in it -> proposes moving it to the next phase
//      ('advance_project_phase'), carried out with the approver's permissions.
//   4. Closed without results: marked completed with no before/after figures
//      or savings recorded -> a notice.
//
// Pure: takes rows, returns findings. No AI model is involved.
import type { Finding } from './followThrough.ts';
import { hashKey } from './steward.ts';

export const PHASES = ['define', 'measure', 'analyze', 'improve', 'control'] as const;
export type Phase = typeof PHASES[number];
const PHASE_NAME: Record<Phase, string> = { define: 'Define', measure: 'Measure', analyze: 'Analyze', improve: 'Improve', control: 'Control' };

export interface ProjectRow {
  id: string;
  name: string;
  phase: string | null;
  status: string | null;
  created_at: string | null;
  completion_date: string | null;
  expected_savings: number | null;
  project_data: Record<string, unknown> | null;
  define_data: Record<string, unknown> | null;
  measure_data: Record<string, unknown> | null;
  analyze_data: Record<string, unknown> | null;
  improve_data: Record<string, unknown> | null;
  control_data: Record<string, unknown> | null;
  closure_data: Record<string, unknown> | null;
}

export interface ProjectMetric {
  id: string;
  name: string;
  /** Recent readings, any order. */
  recent: Array<{ value: number; timestamp: string }>;
  /** Causes the team confirmed in root-cause analyses of this metric (Root Cause page). */
  confirmedCauses?: number;
}

const DAY = 86_400_000;
const STALE_DATA_MS = 14 * DAY;
const OLD_PROJECT_MS = 60 * DAY;
const BASELINE_TOLERANCE = 0.1;

// ---------- reading a project ----------
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
    : typeof v === 'number' ? String(v)
    : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean).join('; ')
    : '';
const first = (...vs: unknown[]) => vs.map(str).find(Boolean) ?? '';
const num = (v: unknown): number | null => {
  // "12", "12%", "$4,000", "57 minutes": the leading number.
  const m = str(v).match(/^[-+]?\$?\s*(\d[\d,]*(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, '')) * (str(v).trim().startsWith('-') ? -1 : 1);
  return Number.isFinite(n) ? n : null;
};
const countOf = (v: unknown) => (Array.isArray(v) ? v.length : str(v) ? 1 : 0);

/** What a project contains, from the current format (project_data) or the older per-phase columns. */
export function readProject(p: ProjectRow) {
  const pd = obj(p.project_data);
  const define = obj(pd.define), measure = obj(pd.measure), analyze = obj(pd.analyze), improve = obj(pd.improve), control = obj(pd.control);
  const charter = obj(define.charter);
  const plan = obj(measure.collectionPlan);
  const context = obj(analyze.problemContext);
  const kpi = obj(obj(measure.msaResults).kpi);
  const d0 = obj(p.define_data), m0 = obj(p.measure_data), a0 = obj(p.analyze_data), i0 = obj(p.improve_data), c0 = obj(p.control_data);
  const closure = { ...obj(p.closure_data), ...obj(control.closureData) };
  const checklist = obj(control.closureChecklist);

  const fishboneCauses = arr(analyze.fishbone).reduce<number>((n, c) => n + arr(obj(c).causes).length, 0);
  return {
    problem: first(charter.problemStatement, d0.problemStatement),
    goal: first(charter.goalStatement, d0.projectGoal),
    scope: first(charter.scope, d0.inScope),
    businessCase: first(charter.businessCase, d0.businessImpact),
    stakeholders: Math.max(arr(define.stakeholders).length, countOf(d0.stakeholders)),
    metricId: first(kpi.id),
    metricName: first(kpi.name, context.kpi, a0.selectedKPI, d0.targetMetric, plan.metric),
    dataSource: first(plan.dataSource, m0.dataSource),
    frequency: first(plan.frequency, m0.collectionFrequency, m0.frequency),
    baseline: num(first(context.baseline, d0.currentValue, a0.baselineValue)),
    target: num(first(context.target, d0.targetValue, a0.targetValue)),
    rootCauses: arr(analyze.rootCauses).length + arr(a0.rootCauses).length + arr(analyze.fiveWhys).length + fishboneCauses,
    solutions: arr(improve.solutions).length + arr(i0.solutions).length,
    controls: arr(control.sops).length + arr(control.monitoring).length + arr(c0.sops).length + arr(c0.monitoring).length +
      Object.values(checklist).filter((v) => v === true).length,
    closureResults: Boolean(first(closure.beforeKPI) && first(closure.afterKPI)) || Boolean(first(closure.financialSavings)) || Number(p.expected_savings ?? 0) > 0,
  };
}
export type ProjectContent = ReturnType<typeof readProject>;

/** What each phase still needs, in the words shown to the team. */
export function phaseGaps(c: ProjectContent): Record<Phase, string[]> {
  return {
    define: [
      !c.problem && 'Write the problem statement (Define → Project charter).',
      !c.goal && 'Write a measurable goal statement, for example "reduce X from 12% to 9% by June".',
      !c.scope && 'Say what is in scope.',
      !c.stakeholders && 'Add at least a sponsor and a project lead (Define → Stakeholders).',
    ].filter((x): x is string => Boolean(x)),
    measure: [
      !c.metricName && 'Choose the metric the project will move (Measure → KPI).',
      !(c.dataSource && c.frequency) && 'Fill in the data collection plan: where the data comes from and how often.',
      c.baseline === null && 'Record the baseline: the metric’s value before any change.',
      c.target === null && 'Set a target value for the metric.',
    ].filter((x): x is string => Boolean(x)),
    analyze: [
      !c.rootCauses && 'Identify root causes (fishbone, 5 whys or Pareto) and record them in Analyze.',
    ].filter((x): x is string => Boolean(x)),
    improve: [
      !c.solutions && 'Add at least one solution to try, linked to a root cause (Improve).',
    ].filter((x): x is string => Boolean(x)),
    control: [
      !c.controls && 'Put a control in place: an SOP, monitoring, or the control chart in the closure checklist.',
    ].filter((x): x is string => Boolean(x)),
  };
}

/** The first phase that still has gaps, or null when every phase is covered. */
export function reachedPhase(gaps: Record<Phase, string[]>): Phase | null {
  return PHASES.find((ph) => gaps[ph].length > 0) ?? null;
}

const fmtNum = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3))));
const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "reduce ... by 25%" / "increase ... by 10 percent" in a goal statement. */
export function goalChange(goal: string): { direction: -1 | 1; pct: number } | null {
  const m = goal.match(/\b(reduc\w*|lower\w*|decreas\w*|cut\w*|increas\w*|improv\w*|rais\w*|boost\w*)\b[^.%]*?\bby\s+(\d+(?:\.\d+)?)\s*(%|percent)/i);
  if (!m) return null;
  const pct = Number(m[2]);
  if (!(pct > 0 && pct < 100)) return null;
  return { direction: /^(reduc|lower|decreas|cut)/i.test(m[1]) ? -1 : 1, pct };
}

export interface DataCheck { code: string; text: string }

/** Facts from the data that the team should see. `code` stays the same while the
 *  problem does (the text can change as readings arrive), so notices aren't
 *  filed again for every new reading. */
export function dataChecks(c: ProjectContent, metric: ProjectMetric | null, nowMs: number): DataCheck[] {
  const out: DataCheck[] = [];
  const push = (code: string, text: string) => out.push({ code, text });
  if (metric && metric.recent.length) {
    const latest = Math.max(...metric.recent.map((r) => Date.parse(r.timestamp)).filter(Number.isFinite));
    if (nowMs - latest > STALE_DATA_MS) {
      push(`stale@${new Date(latest).toISOString().slice(0, 10)}`, `${metric.name} has had no readings since ${fmtDate(latest)}, so the baseline, capability and control charts can’t use current data. Fix the feed before measuring results.`);
    }
    const values = metric.recent.map((r) => Number(r.value)).filter(Number.isFinite);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    if (c.baseline !== null && values.length >= 5 && mean !== 0 && Math.abs(c.baseline - mean) / Math.abs(mean) > BASELINE_TOLERANCE) {
      push('baseline', `The recorded baseline is ${fmtNum(c.baseline)}, but the last ${values.length} readings of ${metric.name} average ${fmtNum(mean)}. Check which is right before judging improvement against it.`);
    }
  } else if (metric) {
    push('no-data', `${metric.name} has no readings yet, so progress can’t be measured. Connect its data source or import data.`);
  } else if (c.metricName) {
    push('no-match', `The project’s metric “${c.metricName}” doesn’t match any metric in this workspace, so the co-pilot can’t check it against data.`);
  }

  const change = goalChange(c.goal);
  if (change && c.baseline !== null && c.baseline !== 0 && c.target !== null) {
    const implied = c.baseline * (1 + (change.direction * change.pct) / 100);
    if (Math.abs(c.target - implied) / Math.abs(c.baseline) > 0.25) {
      push('target', `The goal says ${change.direction < 0 ? 'reduce' : 'increase'} by ${change.pct}%, which from the baseline of ${fmtNum(c.baseline)} means about ${fmtNum(implied)}, but the target is set to ${fmtNum(c.target)}. Make them agree so success is judged on one number.`);
    }
  }
  return out;
}

const bullet = (lines: string[]) => lines.map((l) => `• ${l}`).join('\n');

// ---------- the review ----------
export function reviewProjects(projects: ProjectRow[], metrics: ProjectMetric[], nowMs: number): Finding[] {
  const findings: Finding[] = [];
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const byName = new Map(metrics.map((m) => [m.name.trim().toLowerCase(), m]));

  for (const p of projects) {
    const status = (p.status ?? 'active').toLowerCase();
    const c = readProject(p);

    if (status === 'completed') {
      if (!c.closureResults) {
        const stored = PHASES.includes(p.phase as Phase) ? PHASE_NAME[p.phase as Phase] : null;
        findings.push({
          kind: 'notice',
          title: `${p.name} was closed without results`,
          description: `This project is marked completed${stored && stored !== 'Control' ? ` while still in ${stored}` : ''}, but no before-and-after figures or savings are recorded.\n\nAdd them in Control → Closure so the organization can see what the project achieved, or reopen it if the work isn’t finished.`,
          rationale: 'Without recorded results a completed project can’t be counted in savings or used as evidence for similar work.',
          priority: 'low',
          dedupe_key: `copilot-closure:${p.id}`,
          subject_id: p.id,
          subject_table: 'dmaic_projects',
          payload: { project_id: p.id },
        });
      }
      continue;
    }
    if (status !== 'active') continue;

    const metric = (c.metricId && byId.get(c.metricId)) || (c.metricName && byName.get(c.metricName.toLowerCase())) || null;
    // Causes confirmed on the Root Cause page for this metric count as the project's root causes.
    const content = metric?.confirmedCauses ? { ...c, rootCauses: c.rootCauses + metric.confirmedCauses } : c;
    const gaps = phaseGaps(content);
    const reached = reachedPhase(gaps);
    const stored = PHASES.includes(p.phase as Phase) ? p.phase as Phase : 'define';
    const checks = dataChecks(content, metric, nowMs);

    // Ready to move on: everything in the stored phase is done.
    const storedIdx = PHASES.indexOf(stored);
    const reachedIdx = reached ? PHASES.indexOf(reached) : PHASES.length;
    if (reachedIdx > storedIdx && storedIdx < PHASES.length - 1) {
      const next = PHASES[storedIdx + 1];
      findings.push({
        kind: 'advance_project_phase',
        title: `Move ${p.name} to ${PHASE_NAME[next]}`,
        description: `Everything ${PHASE_NAME[stored]} needs is in place. Approving moves the project to ${PHASE_NAME[next]}; nothing else changes.`,
        rationale: `${PHASE_NAME[stored]} has its essentials recorded, so the project can move on.`,
        priority: 'low',
        dedupe_key: `copilot-advance:${p.id}:${stored}`,
        subject_id: p.id,
        subject_table: 'dmaic_projects',
        payload: { project_id: p.id, from_phase: stored, to_phase: next },
      });
    }

    if (!reached && !checks.length) continue;
    const behind = reached && reachedIdx < storedIdx
      ? `It’s marked as ${PHASE_NAME[stored]}, but ${PHASE_NAME[reached]} isn’t finished yet.\n\n`
      : '';
    const lines = [...(reached ? gaps[reached] : []), ...checks.map((x) => x.text)];
    const age = p.created_at ? nowMs - Date.parse(p.created_at) : 0;
    findings.push({
      kind: 'notice',
      title: reached ? `${p.name}: next steps for ${PHASE_NAME[reached]}` : `${p.name}: check the data`,
      description: `${behind}${reached ? `To finish ${PHASE_NAME[reached]}:\n` : ''}${bullet(lines)}`,
      rationale: reached
        ? `${PHASE_NAME[reached]} is the first phase with missing essentials. Later phases depend on it.`
        : 'Every phase has its essentials, but the data doesn’t support the numbers yet.',
      priority: checks.length && age > OLD_PROJECT_MS ? 'medium' : 'low',
      dedupe_key: `copilot-next:${p.id}:${reached ?? 'done'}:${hashKey([...(reached ? gaps[reached] : []), ...checks.map((x) => x.code)])}`,
      subject_id: p.id,
      subject_table: 'dmaic_projects',
      payload: { project_id: p.id, phase: reached, stored_phase: stored, missing: reached ? gaps[reached] : [], checks: checks.map((x) => x.code) },
    });
  }
  return findings;
}
