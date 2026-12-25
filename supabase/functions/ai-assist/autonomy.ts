// Agent autonomy: carrying out allowed actions without approval, and undoing
// them. Only kinds in AUTO_KINDS can ever run automatically, and only where
// an admin switched that kind to automatic (ai_settings.autonomy). Each one
// goes through the normal approval code (same checks, same audit trail,
// marked automatic and naming the admin who allowed it) and keeps what is
// needed to undo it for UNDO_HOURS.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CLOSED, decideAction } from './decide.ts';

export const AUTO_KINDS = ['dismiss_alerts', 'create_action_item'] as const;
export type AutoKind = typeof AUTO_KINDS[number];
export const UNDO_HOURS = 24;
/** At most this many automatic actions per workspace per agent run. */
export const MAX_AUTO_PER_RUN = 25;

export type Autonomy = Partial<Record<string, { mode?: string; set_by?: string | null; set_at?: string }>>;

/** The admin who switched a kind to automatic, or null if it needs approval. */
export function autoEnabledBy(autonomy: Autonomy | null | undefined, kind: string): string | null {
  if (!(AUTO_KINDS as readonly string[]).includes(kind)) return null;
  const e = autonomy?.[kind];
  return e?.mode === 'auto' && e.set_by ? e.set_by : null;
}

type AlertSnapshot = { id: string; status: string; resolution_notes: string | null; is_read: boolean | null };

/** Carries out one filed action automatically. Never throws; returns what happened. */
export async function executeAuto(admin: SupabaseClient, action: Record<string, unknown>, enabledBy: string) {
  const kind = String(action.kind);
  if (!(AUTO_KINDS as readonly string[]).includes(kind)) return { ok: false, reason: 'not allowed' };
  const orgId = String(action.organization_id);
  let undo: Record<string, unknown> = {};

  if (kind === 'dismiss_alerts') {
    // Remember each alert's state so undo can put it back exactly.
    const ids = ((action.payload as { alert_ids?: unknown })?.alert_ids ?? []) as unknown[];
    const alertIds = ids.filter((x): x is string => typeof x === 'string').slice(0, 100);
    const { data: before } = await admin.from('alerts').select('id, status, resolution_notes, is_read')
      .eq('organization_id', orgId).in('id', alertIds).not('status', 'in', `(${CLOSED.join(',')})`);
    undo = { alerts: (before ?? []) as AlertSnapshot[] };
  }

  const r = await decideAction(admin, admin, enabledBy, action, 'approve', {}, { auto: true }).catch(() => ({ status: 'failed' as const }));
  if (r.status !== 'approved') return { ok: false, reason: (r as { error?: string }).error ?? 'could not carry it out' };

  if (kind === 'create_action_item') undo = { action_item_id: (r as { result_id?: string }).result_id ?? null };
  await admin.from('ai_investigation_actions').update({
    auto_executed: true,
    undo,
    undo_until: new Date(Date.now() + UNDO_HOURS * 3_600_000).toISOString(),
  }).eq('id', action.id as string);
  return { ok: true };
}

/**
 * Undoes an automatic action within its window, with the member's own client
 * (their permissions apply). Returns an error message for people, or null.
 */
export async function undoAuto(userDb: SupabaseClient, admin: SupabaseClient, action: Record<string, unknown>, userId: string): Promise<string | null> {
  if (!action.auto_executed || action.status !== 'approved') return 'Only actions the agents carried out automatically can be undone.';
  if (action.undone_at) return 'This was already undone.';
  if (!action.undo_until || Date.parse(String(action.undo_until)) < Date.now()) return `The ${UNDO_HOURS}-hour undo window has passed. Change it by hand instead.`;
  const orgId = String(action.organization_id);
  const undo = (action.undo ?? {}) as { alerts?: AlertSnapshot[]; action_item_id?: string | null };

  if (action.kind === 'dismiss_alerts') {
    let restored = 0;
    for (const a of undo.alerts ?? []) {
      // Only alerts still dismissed: anything someone changed since is left alone.
      const { data, error } = await userDb.from('alerts')
        .update({ status: a.status, resolution_notes: a.resolution_notes, is_read: a.is_read ?? false })
        .eq('id', a.id).eq('organization_id', orgId).eq('status', 'dismissed').select('id');
      if (error) return 'You can’t change these alerts.';
      restored += data?.length ?? 0;
    }
    if (!restored && (undo.alerts ?? []).length) return 'Those alerts have been changed since, so there was nothing to undo.';
  } else if (action.kind === 'create_action_item') {
    if (!undo.action_item_id) return 'There is no action item to remove.';
    const { data, error } = await userDb.from('action_items').delete()
      .eq('id', undo.action_item_id).eq('organization_id', orgId).eq('status', 'open').eq('progress', 0).select('id');
    if (error) return 'You can’t remove that action item.';
    if (!data?.length) return 'Someone has started on that action item, so it was left in place.';
  } else {
    return 'This action can’t be undone.';
  }

  const now = new Date().toISOString();
  await admin.from('ai_investigation_actions').update({ status: 'dismissed', undone_at: now, undone_by: userId, error: 'Undone after it ran automatically.' })
    .eq('id', action.id as string);
  await admin.from('audit_logs').insert({
    organization_id: orgId, user_id: userId, action: 'ai_action_undone', entity_type: 'ai_investigation_actions', entity_id: action.id,
    entity_name: String(action.title ?? ''), severity: 'info', description: `Undid an automatic agent action: ${action.title}`,
    metadata: { kind: action.kind, agent: action.agent },
  }).then(() => {}, () => {});
  return null;
}
