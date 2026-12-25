-- Alert triage agent: proposes dismissing stale, duplicate or bad-data
-- alerts ('dismiss_alerts', payload.alert_ids), and groups alerts that are
-- probably one issue (a notice). It starts switched off, like every agent
-- except follow-through; admins turn it on from the AI agents page.
alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_kind_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_kind_check check (kind in (
  'create_action_item', 'start_root_cause', 'acknowledge_alert', 'reopen_action_item', 'notice', 'dismiss_alerts'
));
