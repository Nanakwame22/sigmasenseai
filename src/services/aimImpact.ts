// AIM impact and decision data, read straight from what the organization has
// recorded. Nothing here estimates money: savings and costs appear only where
// a team entered them on a project or a Kaizen/CAPA item.
import { supabase } from '../lib/supabase';
import { lowerIsBetter } from './aiEngine';

const DAY_MS = 86_400_000;

export interface ProjectValue {
  id: string;
  name: string;
  phase: string | null;
  status: string | null;
  expectedSavings: number | null;
  isSample: boolean;
  updatedAt: string | null;
}

export interface KaizenValue {
  id: string;
  title: string;
  type: string | null;
  status: string | null;
  estimatedSavings: number | null;
  costEstimate: number | null;
  actualCost: number | null;
}

export interface ImpactLedger {
  projects: ProjectValue[];
  kaizen: KaizenValue[];
  totals: {
    /** Expected yearly savings recorded on projects still in progress. */
    activeExpected: number;
    /** Expected yearly savings recorded on completed projects. */
    completedExpected: number;
    projectsWithSavings: number;
    projectsWithoutSavings: number;
    kaizenSavings: number;
    kaizenCost: number;
  };
}

const COMPLETED = ['completed', 'closed', 'done'];

export async function loadImpactLedger(orgId: string): Promise<ImpactLedger> {
  const [projectsRes, kaizenRes] = await Promise.all([
    supabase
      .from('dmaic_projects')
      .select('id, name, phase, status, expected_savings, project_data, updated_at')
      .eq('organization_id', orgId)
      .order('updated_at', { ascending: false }),
    supabase
      .from('kaizen_items')
      .select('id, title, type, status, estimated_savings, cost_estimate, actual_cost')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false }),
  ]);

  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const projects: ProjectValue[] = (projectsRes.data ?? [])
    .filter((p) => p.status !== 'archived')
    .map((p) => ({
      id: p.id,
      name: p.name,
      phase: p.phase,
      status: p.status,
      expectedSavings: num(p.expected_savings),
      isSample: (p.project_data as { sample?: unknown } | null)?.sample === true || (p.project_data as { sample?: unknown } | null)?.sample === 'true',
      updatedAt: p.updated_at,
    }));
  const kaizen: KaizenValue[] = (kaizenRes.data ?? []).map((k) => ({
    id: k.id,
    title: k.title,
    type: k.type,
    status: k.status,
    estimatedSavings: num(k.estimated_savings),
    costEstimate: num(k.cost_estimate),
    actualCost: num(k.actual_cost),
  }));

  const real = projects.filter((p) => !p.isSample);
  const sum = (list: Array<number | null>) => list.reduce<number>((s, v) => s + (v ?? 0), 0);
  return {
    projects,
    kaizen,
    totals: {
      activeExpected: sum(real.filter((p) => !COMPLETED.includes(p.status ?? '')).map((p) => p.expectedSavings)),
      completedExpected: sum(real.filter((p) => COMPLETED.includes(p.status ?? '')).map((p) => p.expectedSavings)),
      projectsWithSavings: real.filter((p) => p.expectedSavings !== null).length,
      projectsWithoutSavings: real.filter((p) => p.expectedSavings === null).length,
      kaizenSavings: sum(kaizen.map((k) => k.estimatedSavings)),
      kaizenCost: sum(kaizen.map((k) => k.actualCost ?? k.costEstimate)),
    },
  };
}

export async function saveExpectedSavings(projectId: string, amount: number | null) {
  return supabase.from('dmaic_projects').update({ expected_savings: amount, updated_at: new Date().toISOString() }).eq('id', projectId);
}

// ── Decision queue ──────────────────────────────────────────────────────────

export type DecisionKind = 'alert' | 'overdue' | 'off_target' | 'stale' | 'recommendation';

export interface DecisionItem {
  id: string;
  kind: DecisionKind;
  /** 1 = most urgent. */
  rank: number;
  title: string;
  detail: string;
  evidence: string[];
  link: { label: string; to: string };
}

export async function loadDecisionQueue(orgId: string): Promise<DecisionItem[]> {
  const nowIso = new Date().toISOString();
  const [alertsRes, actionsRes, metricsRes, recsRes, freshRes] = await Promise.all([
    supabase
      .from('alerts')
      .select('id, title, severity, created_at')
      .eq('organization_id', orgId)
      .in('status', ['new', 'acknowledged'])
      .in('severity', ['critical', 'high'])
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('action_items')
      .select('id, title, due_date, priority, assignee, progress')
      .eq('organization_id', orgId)
      .not('status', 'in', '(completed,cancelled)')
      .lt('due_date', nowIso)
      .order('due_date', { ascending: true })
      .limit(20),
    supabase
      .from('metrics')
      .select('id, name, unit, current_value, target_value, tags')
      .eq('organization_id', orgId),
    supabase
      .from('recommendations')
      .select('id, title, description, impact_score, confidence_score, effort_score, expected_impact, created_at')
      .eq('organization_id', orgId)
      .in('status', ['pending', 'in_progress'])
      .order('impact_score', { ascending: false })
      .limit(10),
    supabase.rpc('ss_data_freshness', { p_org: orgId }),
  ]);

  const items: DecisionItem[] = [];

  // Open critical / high alerts, grouped by title so repeats show once.
  const groups = new Map<string, { title: string; severity: string; count: number; latest: string }>();
  for (const a of alertsRes.data ?? []) {
    const key = `${a.severity}|${a.title}`;
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { title: a.title, severity: a.severity, count: 1, latest: a.created_at });
  }
  for (const g of groups.values()) {
    items.push({
      id: `alert-${g.severity}-${g.title}`,
      kind: 'alert',
      rank: g.severity === 'critical' ? 1 : 3,
      title: g.title,
      detail: `${g.severity === 'critical' ? 'Critical' : 'High'} alert${g.count > 1 ? `, raised ${g.count} times` : ''}, still open.`,
      evidence: [`Latest ${new Date(g.latest).toLocaleDateString()}`, `${g.count} open`],
      link: { label: 'Review alerts', to: '/dashboard/alerts' },
    });
  }

  for (const a of actionsRes.data ?? []) {
    const daysLate = Math.max(1, Math.floor((Date.now() - new Date(a.due_date).getTime()) / DAY_MS));
    items.push({
      id: `action-${a.id}`,
      kind: 'overdue',
      rank: 2,
      title: a.title,
      detail: `Overdue by ${daysLate} day${daysLate === 1 ? '' : 's'}${a.assignee ? `, assigned to ${a.assignee}` : ', no owner'}.`,
      evidence: [`Due ${new Date(a.due_date).toLocaleDateString()}`, `${a.progress ?? 0}% done`, a.priority ? `${a.priority} priority` : 'no priority set'],
      link: { label: 'Open Action Tracker', to: '/dashboard/action-tracker' },
    });
  }

  // Metrics off target, where the name makes the better direction clear.
  for (const m of metricsRes.data ?? []) {
    const tags: string[] = m.tags ?? [];
    if (tags.includes('sample') || tags.includes('cpi-bridge')) continue;
    if (m.current_value === null || m.target_value === null || Number(m.target_value) === 0) continue;
    const lower = lowerIsBetter(m.name);
    if (lower === null) continue;
    const cur = Number(m.current_value);
    const tgt = Number(m.target_value);
    const gapPct = ((cur - tgt) / Math.abs(tgt)) * 100;
    const worse = lower ? gapPct > 10 : gapPct < -10;
    if (!worse) continue;
    const unit = m.unit ? ` ${m.unit}` : '';
    items.push({
      id: `metric-${m.id}`,
      kind: 'off_target',
      rank: 4,
      title: `${m.name} is ${Math.abs(gapPct).toFixed(0)}% ${lower ? 'above' : 'below'} target`,
      detail: `Latest value ${cur}${unit} against a target of ${tgt}${unit} (${lower ? 'lower' : 'higher'} is better).`,
      evidence: ['Latest recorded value', 'Target set on the metric'],
      link: { label: 'Analyze drivers', to: '/dashboard/analyze' },
    });
  }

  const fresh = (freshRes.data ?? null) as { stale_count?: number; metrics_with_data?: number; newest_at?: string | null } | null;
  if (fresh && (fresh.stale_count ?? 0) > 0) {
    items.push({
      id: 'stale-data',
      kind: 'stale',
      rank: 2,
      title: `${fresh.stale_count} of ${fresh.metrics_with_data} metrics have stopped updating`,
      detail: 'Decisions based on old readings can point the wrong way. Reconnect or refresh the data first.',
      evidence: fresh.newest_at ? [`Newest reading ${new Date(fresh.newest_at).toLocaleDateString()}`] : [],
      link: { label: 'See which metrics', to: '/dashboard/metrics?filter=stale' },
    });
  }

  for (const r of recsRes.data ?? []) {
    const evidence = [
      r.impact_score != null ? `Impact score ${r.impact_score}` : null,
      r.confidence_score != null ? `Engine confidence ${r.confidence_score}%` : null,
      r.effort_score != null ? `Effort score ${r.effort_score}` : null,
    ].filter(Boolean) as string[];
    items.push({
      id: `rec-${r.id}`,
      kind: 'recommendation',
      rank: 5,
      title: r.title,
      detail: r.expected_impact || r.description || 'Open recommendation awaiting a decision.',
      evidence,
      link: { label: 'Open recommendations', to: '/dashboard/aim?section=recommendations' },
    });
  }

  return items.sort((a, b) => a.rank - b.rank);
}
