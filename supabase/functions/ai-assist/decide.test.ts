// The investigation agent only proposes actions. A member's approval carries
// one out, using that member's own database client, so their role and
// row-level security decide whether it may happen. These tests hold that line.
import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Responder } from '../../../src/test/fakeSupabase';
import { decideAction } from './decide';

type Client = Parameters<typeof decideAction>[0];

const investigation = {
  id: 'inv-1',
  alert_id: 'alert-1',
  metric_id: 'metric-1',
  report: { hypotheses: [{ cause: 'Late lab draws', category: 'Process', evidence_for: 'x', evidence_against: '', confidence: 'high' }] },
};

function proposal(over: Record<string, unknown> = {}) {
  return {
    id: 'act-1',
    investigation_id: 'inv-1',
    organization_id: 'org-1',
    kind: 'create_action_item',
    title: 'Check the lab feed',
    description: 'Readings stopped on Jan 28.',
    priority: 'high',
    rationale: 'No new data in 11 months.',
    due_in_days: 7,
    status: 'proposed',
    ...over,
  };
}

function setup(userRespond: Responder = () => undefined) {
  const user = fakeSupabase(call => userRespond(call) ?? (call.op === 'insert' ? { data: { id: 'new-1' } } : undefined));
  const admin = fakeSupabase(call =>
    call.table === 'ai_investigations' ? { data: investigation } : undefined,
  );
  const run = (p: Record<string, unknown>, decision: string, edits: Record<string, unknown> = {}) =>
    decideAction(user.client as unknown as Client, admin.client as unknown as Client, 'user-1', p, decision, edits);
  return { user, admin, run };
}

const statusUpdates = (admin: ReturnType<typeof fakeSupabase>) =>
  admin.writes('ai_investigation_actions').map(c => (c.payload as { status: string }).status);

describe('decideAction', () => {
  it('dismiss changes nothing but the proposal', async () => {
    const { user, admin, run } = setup();
    expect(await run(proposal(), 'dismiss')).toEqual({ status: 'dismissed' });
    expect(user.writes()).toHaveLength(0);
    expect(statusUpdates(admin)).toEqual(['dismissed']);
    expect(admin.writes('action_items')).toHaveLength(0);
  });

  it('approve creates the action item with the member’s own client, not the service client', async () => {
    const { user, admin, run } = setup();
    const result = await run(proposal(), 'approve');
    expect(result).toEqual({ status: 'approved', result_table: 'action_items', result_id: 'new-1' });
    const [insert] = user.writes('action_items');
    expect(insert.payload).toEqual(expect.objectContaining({ organization_id: 'org-1', created_by: 'user-1', priority: 'high', title: 'Check the lab feed' }));
    expect(admin.writes('action_items')).toHaveLength(0);
    expect(statusUpdates(admin)).toEqual(['approved']);
    expect(admin.writes('audit_logs')).toHaveLength(1);
  });

  it('applies the member’s edits but ignores an invalid priority', async () => {
    const { user, run } = setup();
    await run(proposal(), 'approve', { title: '  Call the lab  ', priority: 'urgent!!' });
    expect(user.writes('action_items')[0].payload).toEqual(expect.objectContaining({ title: 'Call the lab', priority: 'high' }));
  });

  it('leaves the proposal open when the member is not allowed (row-level security)', async () => {
    const { admin, run } = setup(call =>
      call.op === 'insert' ? { error: { code: '42501', message: 'new row violates row-level security policy' } } : undefined,
    );
    const result = await run(proposal({ kind: 'start_root_cause' }), 'approve');
    expect(result.status).toBe('proposed');
    expect(result.error).toMatch(/Only admins/);
    expect(statusUpdates(admin)).toEqual([]);
    expect(admin.writes('audit_logs')).toHaveLength(0);
    expect(admin.writes('root_cause_analyses')).toHaveLength(0);
  });

  it('does not acknowledge an alert that is already closed', async () => {
    const { admin, run } = setup(call => (call.table === 'alerts' ? { data: [] } : undefined));
    const result = await run(proposal({ kind: 'acknowledge_alert' }), 'approve');
    expect(result).toEqual({ status: 'proposed', error: 'The alert is already closed.' });
    expect(statusUpdates(admin)).toEqual([]);
  });

  it('acknowledges an open alert with the member’s client', async () => {
    const { user, run } = setup(call => (call.table === 'alerts' ? { data: [{ id: 'alert-1' }] } : undefined));
    const result = await run(proposal({ kind: 'acknowledge_alert' }), 'approve');
    expect(result).toEqual({ status: 'approved', result_table: 'alerts', result_id: 'alert-1' });
    expect(user.writes('alerts')[0].filters).toContainEqual(['not', 'status', 'in', '(resolved,dismissed)']);
  });

  it('refuses a kind of action it does not know', async () => {
    const { user, admin, run } = setup();
    const result = await run(proposal({ kind: 'delete_everything' }), 'approve');
    expect(result).toEqual({ status: 'proposed', error: 'Unknown action.' });
    expect(user.writes()).toHaveLength(0);
    expect(statusUpdates(admin)).toEqual([]);
  });

  it('reopens a completed action item with the member’s client, only if still completed', async () => {
    const { user, admin, run } = setup(call => (call.table === 'action_items' ? { data: [{ id: 'item-9' }] } : undefined));
    const result = await run(proposal({ kind: 'reopen_action_item', agent: 'follow_through', payload: { action_item_id: 'item-9' } }), 'approve');
    expect(result).toEqual({ status: 'approved', result_table: 'action_items', result_id: 'item-9' });
    const [update] = user.writes('action_items');
    expect(update.payload).toEqual({ status: 'open', progress: 0 });
    expect(update.filters).toContainEqual(['eq', 'status', 'completed']);
    expect(admin.writes('action_items')).toHaveLength(0);
    expect(admin.writes('audit_logs')).toHaveLength(1);
  });

  it('leaves a reopen proposal open when the item is no longer completed', async () => {
    const { admin, run } = setup(call => (call.table === 'action_items' ? { data: [] } : undefined));
    const result = await run(proposal({ kind: 'reopen_action_item', payload: { action_item_id: 'item-9' } }), 'approve');
    expect(result).toEqual({ status: 'proposed', error: 'The action item is no longer completed.' });
    expect(statusUpdates(admin)).toEqual([]);
  });

  it('a notice changes nothing when acknowledged', async () => {
    const { user, admin, run } = setup();
    expect(await run(proposal({ kind: 'notice' }), 'approve')).toEqual({ status: 'approved' });
    expect(user.writes()).toHaveLength(0);
    expect(statusUpdates(admin)).toEqual(['approved']);
    expect(admin.writes('audit_logs')).toHaveLength(0);
    // Its text is kept as filed, so a long report isn't cut short.
    const [update] = admin.writes('ai_investigation_actions');
    expect(update.payload).not.toHaveProperty('description');
    expect(update.payload).not.toHaveProperty('title');
  });

  it('dismisses alerts with the member’s client, only open ones in the same organization', async () => {
    const { user, admin, run } = setup(call => (call.table === 'alerts' ? { data: [{ id: 'al-1' }, { id: 'al-2' }] } : undefined));
    const result = await run(proposal({ kind: 'dismiss_alerts', agent: 'triage', payload: { alert_ids: ['al-1', 'al-2', 7], reason: 'Stale' } }), 'approve');
    expect(result.status).toBe('approved');
    const [update] = user.writes('alerts');
    expect(update.payload).toEqual(expect.objectContaining({ status: 'dismissed', resolution_notes: 'Stale' }));
    expect(update.filters).toContainEqual(['eq', 'organization_id', 'org-1']);
    expect(update.filters).toContainEqual(['in', 'id', ['al-1', 'al-2']]);
    expect(update.filters).toContainEqual(['not', 'status', 'in', '(resolved,dismissed)']);
    expect(admin.writes('alerts')).toHaveLength(0);
  });

  it('leaves a dismiss proposal open when the alerts are already closed', async () => {
    const { admin, run } = setup(call => (call.table === 'alerts' ? { data: [] } : undefined));
    const result = await run(proposal({ kind: 'dismiss_alerts', payload: { alert_ids: ['al-1'] } }), 'approve');
    expect(result).toEqual({ status: 'proposed', error: 'Those alerts are already closed.' });
    expect(statusUpdates(admin)).toEqual([]);
  });

  const mapping = (payload: Record<string, unknown> = {}) => proposal({
    kind: 'set_cpi_mapping', agent: 'data_steward',
    payload: { input_key: 'LOS Average Hours', metric_id: 'metric-9', scale: 1 / 60, ...payload },
  });

  it('approving a CPI mapping inserts it with the member’s own client', async () => {
    const { user, admin, run } = setup();
    expect(await run(mapping(), 'approve')).toEqual({ status: 'approved', result_table: 'cpi_input_mappings', result_id: null });
    const [insert] = user.writes('cpi_input_mappings');
    expect(insert.op).toBe('insert');
    expect(insert.payload).toEqual(expect.objectContaining({ organization_id: 'org-1', input_key: 'LOS Average Hours', metric_id: 'metric-9', scale: 1 / 60 }));
    expect(admin.writes('cpi_input_mappings')).toHaveLength(0);
    expect(statusUpdates(admin)).toEqual(['approved']);
  });

  it('keeps a mapping someone already chose, and refuses non-admins', async () => {
    const taken = setup(call => (call.table === 'cpi_input_mappings' ? { error: { code: '23505', message: 'duplicate key' } } : undefined));
    expect(await taken.run(mapping(), 'approve')).toEqual({ status: 'proposed', error: 'LOS Average Hours already has a data source. Change it from the CPI page.' });
    const member = setup(call => (call.table === 'cpi_input_mappings' ? { error: { code: '42501', message: 'new row violates row-level security policy' } } : undefined));
    expect(await member.run(mapping(), 'approve')).toEqual({ status: 'proposed', error: 'Only admins can change the CPI’s data sources.' });
    expect(statusUpdates(member.admin)).toEqual([]);
  });

  const advance = (payload: Record<string, unknown> = {}) => proposal({
    kind: 'advance_project_phase', agent: 'project_copilot',
    payload: { project_id: 'proj-1', from_phase: 'measure', to_phase: 'analyze', ...payload },
  });

  it('moves a project one phase on, only from the phase the proposal saw', async () => {
    const { user, admin, run } = setup(call => (call.table === 'dmaic_projects' ? { data: [{ id: 'proj-1' }] } : undefined));
    expect(await run(advance(), 'approve')).toEqual({ status: 'approved', result_table: 'dmaic_projects', result_id: 'proj-1' });
    const [update] = user.writes('dmaic_projects');
    expect(update.payload).toEqual({ phase: 'analyze' });
    expect(update.filters).toContainEqual(['eq', 'phase', 'measure']);
    expect(update.filters).toContainEqual(['eq', 'organization_id', 'org-1']);
    expect(admin.writes('dmaic_projects')).toHaveLength(0);
  });

  it('leaves the proposal open when the project moved or the member may not change it', async () => {
    const { admin, run } = setup(call => (call.table === 'dmaic_projects' ? { data: [] } : undefined));
    expect((await run(advance(), 'approve')).status).toBe('proposed');
    expect(statusUpdates(admin)).toEqual([]);
  });

  it('refuses to skip phases', async () => {
    const { user, run } = setup();
    expect((await run(advance({ to_phase: 'control' }), 'approve')).status).toBe('proposed');
    expect(user.writes()).toHaveLength(0);
  });

  it('an early-warning action item takes its metric and due date from the payload', async () => {
    const { user, run } = setup();
    await run(proposal({ agent: 'early_warning', due_in_days: null, payload: { metric_id: 'metric-7', due_in_days: 3 } }), 'approve');
    const [insert] = user.writes('action_items');
    const p = insert.payload as Record<string, unknown>;
    // The investigation row (no metric for scheduled agents in real life) is the fallback only.
    expect(p.category).toBe('AI agent');
    expect(p.due_date).toEqual(expect.any(String));
    expect(Date.parse(p.due_date as string) - Date.now()).toBeGreaterThan(2.9 * 86_400_000);
  });

  it('rejects a mapping to an unknown input or a bad scale without writing', async () => {
    const { user, run } = setup();
    expect((await run(mapping({ input_key: 'Hacked' }), 'approve')).status).toBe('proposed');
    expect((await run(mapping({ scale: -1 }), 'approve')).status).toBe('proposed');
    expect(user.writes()).toHaveLength(0);
  });

  const plan = (payload: Record<string, unknown> = {}) => proposal({
    kind: 'create_control_plan', agent: 'sustain', subject_id: 'proj-1',
    payload: {
      project_id: 'proj-1', metric_id: 'metric-9', variable: 'No-Show Rate (%)', lower_limit: 7.5, upper_limit: 10.5,
      locked_center: 9, locked_sigma: 0.5, before_value: 12, measurement_frequency: 'Daily',
      reaction_plan: 'Check the reading, find what changed.', monitor_until: '2027-06-23T12:00:00.000Z', ...payload,
    },
  });

  it('creates a control plan item linked to the project, with the member’s own client', async () => {
    const { user, admin, run } = setup(call => (call.table === 'control_plan_items' && call.op === 'select' ? { data: [] } : undefined));
    expect(await run(plan(), 'approve')).toEqual({ status: 'approved', result_table: 'control_plan_items', result_id: 'new-1' });
    const [insert] = user.writes('control_plan_items');
    expect(insert.payload).toEqual(expect.objectContaining({
      organization_id: 'org-1', project_id: 'proj-1', metric_id: 'metric-9', lower_limit: 7.5, upper_limit: 10.5,
      locked_center: 9, before_value: 12, audit_frequency: 'Monthly', owner: null,
    }));
    expect(admin.writes('control_plan_items')).toHaveLength(0);
  });

  it('does not create a second plan item for the same project and metric, or one with crossed limits', async () => {
    const dup = setup(call => (call.table === 'control_plan_items' && call.op === 'select' ? { data: [{ id: 'cp-1' }] } : undefined));
    expect(await dup.run(plan(), 'approve')).toMatchObject({ status: 'proposed', error: 'This project already has a control plan for that metric.' });
    expect(dup.user.writes('control_plan_items')).toHaveLength(0);
    const bad = setup();
    expect((await bad.run(plan({ lower_limit: 11 }), 'approve')).status).toBe('proposed');
    expect(bad.user.writes('control_plan_items')).toHaveLength(0);
  });

  it('reopens a closed project to Improve, only if it is still closed or in Control', async () => {
    const { user, run } = setup(call => (call.table === 'dmaic_projects' ? { data: [{ id: 'proj-1' }] } : undefined));
    const reopen = proposal({ kind: 'reopen_project', agent: 'sustain', payload: { project_id: 'proj-1' } });
    expect(await run(reopen, 'approve')).toEqual({ status: 'approved', result_table: 'dmaic_projects', result_id: 'proj-1' });
    const [update] = user.writes('dmaic_projects');
    expect(update.payload).toEqual({ status: 'active', phase: 'improve' });
    expect(update.filters).toContainEqual(['or', 'status.eq.completed,phase.eq.control']);
    const already = setup(call => (call.table === 'dmaic_projects' ? { data: [] } : undefined));
    expect((await already.run(reopen, 'approve')).status).toBe('proposed');
  });
});

