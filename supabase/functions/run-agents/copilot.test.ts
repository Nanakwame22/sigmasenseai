import { describe, expect, it } from 'vitest';
import { goalChange, readProject, reviewProjects, type ProjectMetric, type ProjectRow } from './copilot';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const charter = (over: Record<string, string> = {}) => ({
  problemStatement: 'No-shows waste clinic slots.', goalStatement: 'Reduce the no-show rate by 25% within six months.',
  scope: 'Outpatient scheduling', businessCase: 'Lost revenue', ...over,
});
const projectData = (over: { define?: object; measure?: object; analyze?: object; improve?: object; control?: object } = {}) => ({
  define: { charter: charter(), stakeholders: [{ name: 'Sponsor' }], ...over.define },
  measure: {
    collectionPlan: { metric: 'No-Show Rate', dataSource: 'EHR', frequency: 'daily' },
    msaResults: { kpi: { id: 'm1', name: 'No-Show Rate (%)' } }, ...over.measure,
  },
  analyze: { problemContext: { kpi: 'No-Show Rate (%)', baseline: '12', target: '9' }, rootCauses: [], fishbone: [{ name: 'People', causes: [] }], fiveWhys: [], ...over.analyze },
  improve: { solutions: [], ...over.improve },
  control: { sops: [], monitoring: [], closureChecklist: { sopPublished: false }, closureData: {}, ...over.control },
});
const project = (over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: 'p1', name: 'No-shows', phase: 'analyze', status: 'active', created_at: iso(300), completion_date: null, expected_savings: null,
  project_data: projectData(), define_data: null, measure_data: null, analyze_data: null, improve_data: null, control_data: null, closure_data: null,
  ...over,
});
const readings = (n: number, value: number, endDaysAgo = 0) =>
  Array.from({ length: n }, (_, i) => ({ value, timestamp: iso(endDaysAgo + i) }));
const metric = (over: Partial<ProjectMetric> = {}): ProjectMetric => ({ id: 'm1', name: 'No-Show Rate (%)', recent: readings(30, 12), ...over });

const run = (ps: ProjectRow[], ms: ProjectMetric[] = [metric()]) => reviewProjects(ps, ms, NOW);

describe('next steps', () => {
  it('lists what the first unfinished phase needs', () => {
    const f = run([project()]);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('notice');
    expect(f[0].title).toBe('No-shows: next steps for Analyze');
    expect(f[0].description).toContain('Identify root causes');
    expect(f[0].subject_table).toBe('dmaic_projects');
  });

  it('starts at Define for an empty template, and says when the stored phase is ahead', () => {
    const empty = projectData({ define: { charter: charter({ problemStatement: '', goalStatement: '', scope: '' }), stakeholders: [] } });
    const f = run([project({ project_data: empty, phase: 'analyze' })]);
    expect(f[0].title).toBe('No-shows: next steps for Define');
    expect(f[0].description).toContain('marked as Analyze, but Define isn’t finished');
    expect(f[0].description).toContain('problem statement');
    expect(f[0].description).toContain('sponsor');
  });

  it('reads the older per-phase columns too', () => {
    const c = readProject(project({
      project_data: null,
      define_data: { problemStatement: 'Defects', projectGoal: 'Halve defects', inScope: ['Line 2', 'Line 3'], stakeholders: ['QA team'], currentValue: '4.2%', targetValue: '2 per batch' },
      measure_data: { dataSource: 'MES', collectionFrequency: 'hourly' },
    }));
    expect(c).toMatchObject({ problem: 'Defects', goal: 'Halve defects', scope: 'Line 2; Line 3', stakeholders: 1, baseline: 4.2, target: 2, dataSource: 'MES' });
  });

  it('files again only when what is missing changes, not as readings arrive', () => {
    const a = run([project()], [metric({ recent: readings(30, 15) })]);
    const b = run([project()], [metric({ recent: readings(30, 16) })]);
    expect(a[0].dedupe_key).toBe(b[0].dedupe_key);
    const done = run([project({ project_data: projectData({ analyze: { rootCauses: [{ cause: 'No reminders' }] } }) })]);
    expect(done[0].dedupe_key).not.toBe(a[0].dedupe_key);
  });
});

describe('checks against the data', () => {
  it('flags a stopped feed, a baseline the data disagrees with, and a target that contradicts the goal', () => {
    const data = projectData({ analyze: { problemContext: { kpi: 'No-Show Rate (%)', baseline: '12', target: '0' } } });
    const f = run([project({ project_data: data })], [metric({ recent: readings(30, 9, 330) })]);
    const d = f[0].description;
    expect(d).toContain('no readings since');
    expect(d).toContain('average 9');
    expect(d).toContain('means about 9, but the target is set to 0');
    expect(f[0].priority).toBe('medium');
  });

  it('says when the project’s metric is not in the workspace', () => {
    const f = run([project()], []);
    expect(f[0].description).toContain('doesn’t match any metric');
  });

  it('understands goal statements', () => {
    expect(goalChange('Reduce patient no-show rate by 25% within six months')).toEqual({ direction: -1, pct: 25 });
    expect(goalChange('Increase throughput by 10 percent')).toEqual({ direction: 1, pct: 10 });
    expect(goalChange('Make things better')).toBeNull();
  });
});

describe('moving on and closing', () => {
  it('proposes the next phase when the stored phase is complete', () => {
    const f = run([project({ phase: 'measure' })]);
    const advance = f.find((x) => x.kind === 'advance_project_phase');
    expect(advance?.payload).toEqual({ project_id: 'p1', from_phase: 'measure', to_phase: 'analyze' });
    expect(advance?.title).toBe('Move No-shows to Analyze');
  });

  it('says nothing about a complete project with healthy data', () => {
    const full = projectData({
      analyze: { rootCauses: [{}] }, improve: { solutions: [{}] }, control: { sops: [{}] },
    });
    expect(run([project({ phase: 'control', project_data: full })])).toEqual([]);
  });

  it('flags a project closed without results, and leaves closed ones with results alone', () => {
    const f = run([project({ status: 'completed', phase: 'analyze', project_data: null })]);
    expect(f).toHaveLength(1);
    expect(f[0].title).toBe('No-shows was closed without results');
    expect(f[0].description).toContain('while still in Analyze');
    const withResults = projectData({ control: { closureData: { beforeKPI: '12', afterKPI: '8' } } });
    expect(run([project({ status: 'completed', project_data: withResults })])).toEqual([]);
  });

  it('ignores cancelled or on-hold projects', () => {
    expect(run([project({ status: 'cancelled' })])).toEqual([]);
  });
});

describe('confirmed causes from the Root Cause page', () => {
  it('count toward the Analyze checklist for the project metric', () => {
    const before = run([project()]);
    expect(before[0].description).toContain('Identify root causes');
    const after = run([project()], [metric({ confirmedCauses: 2 })]);
    expect(after.map((f) => f.description).join('\n')).not.toContain('Identify root causes');
  });
});

