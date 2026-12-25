-- Improvement project co-pilot: next-step notices for DMAIC projects, and
-- proposals to move a project to its next phase ('advance_project_phase',
-- payload.project_id, from_phase, to_phase). Approving one updates
-- dmaic_projects with the approver's own permissions (admins, leaders and
-- process owners). Starts switched off.
alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_kind_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_kind_check check (kind in (
  'create_action_item', 'start_root_cause', 'acknowledge_alert', 'reopen_action_item', 'notice', 'dismiss_alerts',
  'set_cpi_mapping', 'advance_project_phase'
));
