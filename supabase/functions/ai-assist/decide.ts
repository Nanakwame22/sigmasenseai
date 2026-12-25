// Approving or dismissing one action the investigation agent proposed.
// Kept apart from index.ts (which starts the server on import) so tests can
// load it. Writes that carry out the action use the member's own client, so
// row-level security and their role decide what they may do; the service
// client only records the decision.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const FISHBONE = ['People', 'Process', 'Equipment', 'Materials', 'Environment', 'Management', 'Measurement'] as const;

export const CLOSED = ['resolved', 'dismissed'];

export const DMAIC_PHASES = ['define', 'measure', 'analyze', 'improve', 'control'];

/** Inputs a CPI data-source mapping may target (matches cpi_input_mappings' check). */
export const CPI_INPUT_KEYS = [
  'ED Wait Time', 'Available Beds', 'Occupied Beds', 'Patients Per Nurse',
  'Readmission Risk', 'Discharges Pending', 'LOS Average Hours', 'Critical Labs Unacknowledged',
];

/** Carry out (or dismiss) one proposed action for a signed-in member. Writes
 *  use the member's own token, so their normal permissions apply. */
export async function decideAction(
  userDb: SupabaseClient,
  admin: SupabaseClient,
  userId: string,
  action: Record<string, unknown>,
  decision: string,
  edits: Record<string, unknown>,
  /** auto: carried out by an agent under an admin's automatic mode (userId is that admin). */
  opts: { auto?: boolean } = {},
) {
  const decided = { decided_by: opts.auto ? null : userId, decided_at: new Date().toISOString() };
  if (decision === 'dismiss') {
    await admin.from('ai_investigation_actions').update({ status: 'dismissed', ...decided }).eq('id', action.id as string);
    return { status: 'dismissed' };
  }
  const { data: inv } = await admin
    .from('ai_investigations')
    .select('id, alert_id, metric_id, report')
    .eq('id', action.investigation_id as string)
    .single();
  const title = String(edits.title ?? action.title).trim().slice(0, 160) || String(action.title);
  const description = String(edits.description ?? action.description).trim().slice(0, 2000);
  const priority = ['low', 'medium', 'high', 'critical'].includes(String(edits.priority)) ? String(edits.priority) : String(action.priority);
  const orgId = action.organization_id as string;

  let resultTable: string | null = null;
  let resultId: string | null = null;
  let failure: string | null = null;

  if (action.kind === 'create_action_item') {
    // Scheduled agents carry the metric and due date in the payload; the
    // investigator has them on the investigation and the proposal.
    const extra = (action.payload ?? {}) as { metric_id?: unknown; due_in_days?: unknown };
    const dueDays = action.due_in_days ?? extra.due_in_days;
    const due = dueDays != null && Number.isFinite(Number(dueDays)) ? new Date(Date.now() + Number(dueDays) * 86_400_000).toISOString() : null;
    const metricId = inv?.metric_id ?? (typeof extra.metric_id === 'string' ? extra.metric_id : null);
    const fromInvestigator = !action.agent || action.agent === 'investigator';
    const { data, error } = await userDb.from('action_items').insert({
      organization_id: orgId,
      title,
      description: `${description}\n\nWhy: ${action.rationale}`.trim(),
      priority,
      status: 'open',
      category: fromInvestigator ? 'AI investigation' : 'AI agent',
      related_metric_id: metricId,
      source_type: 'ai_investigation',
      source_id: inv?.id ?? null,
      created_by: userId,
      due_date: due,
      progress: 0,
      metadata: { alert_id: inv?.alert_id ?? null, investigation_id: inv?.id ?? null, proposed_by: 'ai_agent', agent: action.agent ?? 'investigator', approved_by: userId },
    }).select('id').single();
    if (error) failure = 'Could not create the action item.';
    else { resultTable = 'action_items'; resultId = data.id; }
  } else if (action.kind === 'start_root_cause') {
    const hypotheses = ((inv?.report as { hypotheses?: Array<Record<string, string>> })?.hypotheses ?? []);
    const names = FISHBONE.filter((c) => c !== 'Measurement' || hypotheses.some((h) => h.category === 'Measurement'));
    const colors = ['#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', '#EF4444', '#0EA5E9'];
    const categories = names.map((name, i) => ({
      name,
      color: colors[i % colors.length],
      causes: hypotheses.filter((h) => h.category === name).map((h, j) => ({
        id: `ai-${i}-${j}`,
        title: String(h.cause).slice(0, 200),
        description: String(h.evidence_against ? `${h.evidence_for} Against: ${h.evidence_against}` : h.evidence_for).slice(0, 1000),
        impact: h.confidence === 'high' ? 'high' : h.confidence === 'medium' ? 'medium' : 'low',
        likelihood: h.confidence,
        evidence: String(h.evidence_for).slice(0, 1000),
        validated: false,
      })),
    }));
    const { data, error } = await userDb.from('root_cause_analyses').insert({
      organization_id: orgId,
      title,
      problem_statement: description || title,
      description: String(action.rationale ?? ''),
      analysis_type: 'fishbone',
      categories,
      causes: null,
      root_causes: [],
      action_items: [],
      status: 'in_progress',
      priority,
      metric_id: inv?.metric_id ?? null,
      created_by: userId,
      tags: ['ai-investigation'],
    }).select('id').single();
    if (error) failure = error.code === '42501' || /row-level security/i.test(error.message)
      ? 'Only admins, leaders and process owners can start a root-cause analysis.'
      : 'Could not start the root-cause analysis.';
    else { resultTable = 'root_cause_analyses'; resultId = data.id; }
  } else if (action.kind === 'acknowledge_alert') {
    if (!inv?.alert_id) failure = 'The alert no longer exists.';
    else {
      const { data, error } = await userDb
        .from('alerts')
        .update({ status: 'acknowledged', acknowledged_at: new Date().toISOString(), is_read: true })
        .eq('id', inv.alert_id)
        .not('status', 'in', `(${CLOSED.join(',')})`)
        .select('id');
      if (error) failure = 'Could not acknowledge the alert.';
      else if (!data?.length) failure = 'The alert is already closed.';
      else { resultTable = 'alerts'; resultId = inv.alert_id; }
    }
  } else if (action.kind === 'reopen_action_item') {
    const itemId = String((action.payload as { action_item_id?: string } | null)?.action_item_id ?? action.subject_id ?? '');
    if (!itemId) failure = 'The action item no longer exists.';
    else {
      const { data, error } = await userDb
        .from('action_items')
        .update({ status: 'open', progress: 0 })
        .eq('id', itemId)
        .eq('status', 'completed')
        .select('id');
      if (error) failure = 'Could not reopen the action item.';
      else if (!data?.length) failure = 'The action item is no longer completed.';
      else { resultTable = 'action_items'; resultId = itemId; }
    }
  } else if (action.kind === 'dismiss_alerts') {
    const payload = (action.payload ?? {}) as { alert_ids?: unknown; reason?: unknown };
    const ids = Array.isArray(payload.alert_ids) ? payload.alert_ids.filter((x): x is string => typeof x === 'string').slice(0, 100) : [];
    if (!ids.length) failure = 'There are no alerts to dismiss.';
    else {
      const { data, error } = await userDb
        .from('alerts')
        .update({ status: 'dismissed', is_read: true, resolution_notes: String(payload.reason ?? 'Dismissed after AI triage.').slice(0, 1000) })
        .eq('organization_id', orgId)
        .in('id', ids)
        .not('status', 'in', `(${CLOSED.join(',')})`)
        .select('id');
      if (error) failure = 'Could not dismiss the alerts.';
      else if (!data?.length) failure = 'Those alerts are already closed.';
      else { resultTable = 'alerts'; resultId = data.length === 1 ? data[0].id : null; }
    }
  } else if (action.kind === 'set_cpi_mapping') {
    const payload = (action.payload ?? {}) as { input_key?: unknown; metric_id?: unknown; scale?: unknown };
    const inputKey = String(payload.input_key ?? '');
    const metricId = String(payload.metric_id ?? '');
    const scale = Number(payload.scale ?? 1);
    if (!CPI_INPUT_KEYS.includes(inputKey) || !metricId || !Number.isFinite(scale) || scale <= 0) {
      failure = 'This proposal is incomplete.';
    } else {
      // Insert, not upsert: if someone picked a source meanwhile, keep theirs.
      const { error } = await userDb.from('cpi_input_mappings').insert({
        organization_id: orgId, input_key: inputKey, metric_id: metricId, scale, updated_by: userId,
      });
      if (!error) { resultTable = 'cpi_input_mappings'; resultId = null; }
      else if (error.code === '23505') failure = `${inputKey} already has a data source. Change it from the CPI page.`;
      else if (error.code === '42501' || /row-level security/i.test(error.message)) failure = 'Only admins can change the CPI’s data sources.';
      else failure = 'Could not set the CPI data source.';
    }
  } else if (action.kind === 'advance_project_phase') {
    const payload = (action.payload ?? {}) as { project_id?: unknown; from_phase?: unknown; to_phase?: unknown };
    const projectId = String(payload.project_id ?? action.subject_id ?? '');
    const from = String(payload.from_phase ?? '');
    const to = String(payload.to_phase ?? '');
    if (!projectId || DMAIC_PHASES.indexOf(to) !== DMAIC_PHASES.indexOf(from) + 1 || DMAIC_PHASES.indexOf(from) < 0) {
      failure = 'This proposal is incomplete.';
    } else {
      // Only from the phase the proposal saw, so a project that moved meanwhile isn't moved again.
      const { data, error } = await userDb
        .from('dmaic_projects')
        .update({ phase: to })
        .eq('id', projectId)
        .eq('organization_id', orgId)
        .eq('phase', from)
        .select('id');
      if (error) failure = 'Could not move the project.';
      else if (!data?.length) failure = 'The project has already moved on, or you can’t change it (admins, leaders and process owners can).';
      else { resultTable = 'dmaic_projects'; resultId = projectId; }
    }
  } else if (action.kind === 'create_control_plan') {
    const pl = (action.payload ?? {}) as Record<string, unknown>;
    const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    const textOrNull = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    const projectId = String(pl.project_id ?? action.subject_id ?? '');
    const metricId = String(pl.metric_id ?? '');
    const variable = textOrNull(pl.variable, 200);
    const lower = numOrNull(pl.lower_limit), upper = numOrNull(pl.upper_limit);
    if (!projectId || !metricId || !variable || (lower !== null && upper !== null && lower > upper)) {
      failure = 'This proposal is incomplete.';
    } else {
      // One plan item per project and metric: approving twice must not duplicate it.
      const { data: existing } = await userDb
        .from('control_plan_items').select('id')
        .eq('organization_id', orgId).eq('project_id', projectId).eq('metric_id', metricId).limit(1);
      if (existing?.length) {
        failure = 'This project already has a control plan for that metric.';
      } else {
        const { data, error } = await userDb.from('control_plan_items').insert({
          organization_id: orgId, project_id: projectId, metric_id: metricId, variable,
          measurement_frequency: textOrNull(pl.measurement_frequency, 40), owner: null,
          lower_limit: lower, upper_limit: upper, reaction_plan: textOrNull(pl.reaction_plan, 2000), audit_frequency: 'Monthly',
          locked_center: numOrNull(pl.locked_center), locked_sigma: numOrNull(pl.locked_sigma), before_value: numOrNull(pl.before_value),
          monitor_until: typeof pl.monitor_until === 'string' && Number.isFinite(Date.parse(pl.monitor_until)) ? pl.monitor_until : null,
        }).select('id').single();
        if (error) failure = error.code === '42501' ? 'You can’t change this workspace’s control plan.' : 'Could not create the control plan.';
        else { resultTable = 'control_plan_items'; resultId = data.id; }
      }
    }
  } else if (action.kind === 'reopen_project') {
    const pl = (action.payload ?? {}) as { project_id?: unknown };
    const projectId = String(pl.project_id ?? action.subject_id ?? '');
    if (!projectId) {
      failure = 'This proposal is incomplete.';
    } else {
      // Only a project still closed or in Control; one already reopened is left alone.
      const { data, error } = await userDb
        .from('dmaic_projects')
        .update({ status: 'active', phase: 'improve' })
        .eq('id', projectId)
        .eq('organization_id', orgId)
        .or('status.eq.completed,phase.eq.control')
        .select('id');
      if (error) failure = 'Could not reopen the project.';
      else if (!data?.length) failure = 'The project is already open, or you can’t change it (admins, leaders and process owners can).';
      else { resultTable = 'dmaic_projects'; resultId = projectId; }
    }
  } else if (action.kind === 'notice') {
    // Information only: approving means "got it". Nothing else changes.
  } else {
    failure = 'Unknown action.';
  }

  if (failure) {
    // Leave it proposed so someone with the right role can still approve it.
    return { status: 'proposed', error: failure };
  }
  // A notice is read, not edited: keep its text as filed (reports can be long).
  await admin.from('ai_investigation_actions').update(action.kind === 'notice'
    ? { status: 'approved', error: null, ...decided }
    : { status: 'approved', title, description, priority, result_table: resultTable, result_id: resultId, error: null, ...decided },
  ).eq('id', action.id as string);
  if (action.kind === 'notice') return { status: 'approved' };
  await admin.from('audit_logs').insert({
    organization_id: orgId, user_id: userId,
    action: opts.auto ? 'ai_action_auto_executed' : 'ai_action_approved', entity_type: resultTable, entity_id: resultId, entity_name: title, severity: 'info',
    description: opts.auto
      ? `Carried out automatically by the ${String(action.agent ?? 'investigator').replace(/_/g, ' ')} agent (automatic mode switched on by this admin): ${title}`
      : `Approved an AI-proposed action: ${title}`,
    metadata: { kind: action.kind, agent: action.agent ?? 'investigator', investigation_id: inv?.id ?? null, ...(opts.auto ? { auto: true, enabled_by: userId } : {}) },
  }).then(() => {}, () => {});
  return { status: 'approved', result_table: resultTable, result_id: resultId };
}
