-- Data steward agent: notices about stopped feeds, metrics that never
-- reported and unit mix-ups, plus proposals to map a CPI input to one of the
-- organization's metrics ('set_cpi_mapping', payload.input_key, metric_id,
-- scale). Approving one writes cpi_input_mappings with the approver's own
-- permissions, so only admins can. Starts switched off.
alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_kind_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_kind_check check (kind in (
  'create_action_item', 'start_root_cause', 'acknowledge_alert', 'reopen_action_item', 'notice', 'dismiss_alerts',
  'set_cpi_mapping'
));
