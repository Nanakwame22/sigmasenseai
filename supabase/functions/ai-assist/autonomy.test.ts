import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '../../../src/test/fakeSupabase';
import { autoEnabledBy, executeAuto, undoAuto } from './autonomy';

type Client = Parameters<typeof executeAuto>[0];
const HOUR = 3_600_000;

const dismissAction = (over: Record<string, unknown> = {}) => ({
  id: 'act-1', organization_id: 'org-1', investigation_id: 'run-1', agent: 'triage', kind: 'dismiss_alerts',
  title: 'Dismiss 2 stale alerts', description: 'Feeds stopped.', rationale: 'Stale.', priority: 'low', status: 'proposed',
  payload: { alert_ids: ['a1', 'a2'], reason: 'Stale: the feed stopped.' }, ...over,
});

describe('autoEnabledBy', () => {
  it('only allows the low-risk kinds, and only when switched to automatic', () => {
    const autonomy = {
      dismiss_alerts: { mode: 'auto', set_by: 'admin-1' },
      create_action_item: { mode: 'approve', set_by: 'admin-1' },
      advance_project_phase: { mode: 'auto', set_by: 'admin-1' }, // never allowed, even if stored
    };
    expect(autoEnabledBy(autonomy, 'dismiss_alerts')).toBe('admin-1');
    expect(autoEnabledBy(autonomy, 'create_action_item')).toBeNull();
    expect(autoEnabledBy(autonomy, 'advance_project_phase')).toBeNull();
    expect(autoEnabledBy({}, 'dismiss_alerts')).toBeNull();
    expect(autoEnabledBy(null, 'dismiss_alerts')).toBeNull();
  });
});

describe('executeAuto', () => {
  it('dismisses the alerts through the normal approval path, audited as automatic, and keeps an undo snapshot', async () => {
    const snapshot = [{ id: 'a1', status: 'new', resolution_notes: null, is_read: false }, { id: 'a2', status: 'acknowledged', resolution_notes: 'x', is_read: true }];
    const db = fakeSupabase((call) => {
      if (call.table === 'alerts' && call.op === 'select') return { data: snapshot };
      if (call.table === 'alerts' && call.op === 'update') return { data: [{ id: 'a1' }, { id: 'a2' }] };
      return undefined;
    });
    expect(await executeAuto(db.client as unknown as Client, dismissAction(), 'admin-1')).toEqual({ ok: true });
    const [audit] = db.writes('audit_logs');
    expect(audit.payload).toMatchObject({ action: 'ai_action_auto_executed', user_id: 'admin-1', metadata: expect.objectContaining({ auto: true, enabled_by: 'admin-1' }) });
    const marks = db.writes('ai_investigation_actions').map((c) => c.payload as Record<string, unknown>);
    expect(marks.find((m) => m.status === 'approved')).toMatchObject({ decided_by: null });
    const undoMark = marks.find((m) => m.auto_executed)!;
    expect(undoMark.undo).toEqual({ alerts: snapshot });
    expect(Date.parse(String(undoMark.undo_until)) - Date.now()).toBeGreaterThan(23 * HOUR);
  });
  it('refuses kinds that always need approval', async () => {
    const db = fakeSupabase(() => undefined);
    expect(await executeAuto(db.client as unknown as Client, dismissAction({ kind: 'reopen_project' }), 'admin-1')).toEqual({ ok: false, reason: 'not allowed' });
    expect(db.writes()).toHaveLength(0);
  });
});

describe('undoAuto', () => {
  const done = (over: Record<string, unknown> = {}) => dismissAction({
    status: 'approved', auto_executed: true, undo_until: new Date(Date.now() + HOUR).toISOString(),
    undo: { alerts: [{ id: 'a1', status: 'new', resolution_notes: null, is_read: false }] }, ...over,
  });

  it('puts dismissed alerts back exactly as they were, only if still dismissed, with the member’s client', async () => {
    const user = fakeSupabase((call) => (call.table === 'alerts' ? { data: [{ id: 'a1' }] } : undefined));
    const admin = fakeSupabase(() => undefined);
    expect(await undoAuto(user.client as unknown as Client, admin.client as unknown as Client, done(), 'user-9')).toBeNull();
    const [restore] = user.writes('alerts');
    expect(restore.payload).toEqual({ status: 'new', resolution_notes: null, is_read: false });
    expect(restore.filters).toContainEqual(['eq', 'status', 'dismissed']);
    expect(admin.writes('ai_investigation_actions')[0].payload).toMatchObject({ status: 'dismissed', undone_by: 'user-9' });
    expect(admin.writes('audit_logs')[0].payload).toMatchObject({ action: 'ai_action_undone', user_id: 'user-9' });
  });
  it('refuses outside the window, twice, or for approved (not automatic) actions', async () => {
    const c = fakeSupabase(() => undefined).client as unknown as Client;
    expect(await undoAuto(c, c, done({ undo_until: new Date(Date.now() - 1).toISOString() }), 'u')).toMatch(/undo window has passed/);
    expect(await undoAuto(c, c, done({ undone_at: new Date().toISOString() }), 'u')).toBe('This was already undone.');
    expect(await undoAuto(c, c, done({ auto_executed: false }), 'u')).toMatch(/Only actions the agents carried out automatically/);
  });
  it('removes an automatic action item only if nobody has started it', async () => {
    const item = done({ kind: 'create_action_item', undo: { action_item_id: 'ai-1' } });
    const untouched = fakeSupabase((call) => (call.table === 'action_items' ? { data: [{ id: 'ai-1' }] } : undefined));
    const admin = fakeSupabase(() => undefined);
    expect(await undoAuto(untouched.client as unknown as Client, admin.client as unknown as Client, item, 'u')).toBeNull();
    const [del] = untouched.writes('action_items');
    expect(del.op).toBe('delete');
    expect(del.filters).toEqual(expect.arrayContaining([['eq', 'status', 'open'], ['eq', 'progress', 0]]));
    const started = fakeSupabase((call) => (call.table === 'action_items' ? { data: [] } : undefined));
    expect(await undoAuto(started.client as unknown as Client, admin.client as unknown as Client, item, 'u')).toMatch(/Someone has started/);
  });
});
