-- Sustain agent: keeps improvement gains from slipping after a project ends.
--
-- Control plan items can now belong to a DMAIC project and remember the
-- level the project achieved (locked_center / locked_sigma) and the level
-- before it (before_value), plus how long to watch (monitor_until). The
-- sustain agent proposes a plan when a project reaches Control or is
-- completed ('create_control_plan'), checks monthly that the metric is
-- still at the improved level, and proposes reopening the project if it
-- has slipped ('reopen_project'). Starts switched off.

alter table public.control_plan_items
  add column if not exists project_id uuid references public.dmaic_projects(id) on delete set null,
  add column if not exists locked_center double precision,
  add column if not exists locked_sigma double precision,
  add column if not exists before_value double precision,
  add column if not exists monitor_until timestamptz;

create index if not exists control_plan_items_project_idx on public.control_plan_items (project_id) where project_id is not null;

alter table public.ai_investigations drop constraint if exists ai_investigations_agent_check;
alter table public.ai_investigations add constraint ai_investigations_agent_check check (agent in (
  'investigator', 'follow_through', 'triage', 'data_steward', 'project_copilot', 'early_warning', 'analyst', 'sustain'
));

alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_kind_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_kind_check check (kind in (
  'create_action_item', 'start_root_cause', 'acknowledge_alert', 'reopen_action_item', 'notice', 'dismiss_alerts',
  'set_cpi_mapping', 'advance_project_phase', 'create_control_plan', 'reopen_project'
));

-- Let the Agents page switch it on.
create or replace function public.ss_set_agent_enabled(p_org uuid, p_agent text, p_on boolean)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  result jsonb;
begin
  if p_agent not in ('follow_through', 'triage', 'data_steward', 'project_copilot', 'early_warning', 'analyst', 'sustain') then
    raise exception 'Unknown agent: %', p_agent using errcode = '22023';
  end if;
  insert into public.ai_settings as s (organization_id, agents)
  values (p_org, jsonb_build_object('follow_through', true) || jsonb_build_object(p_agent, p_on))
  on conflict (organization_id) do update
    set agents = coalesce(s.agents, '{"follow_through": true}'::jsonb) || jsonb_build_object(p_agent, p_on),
        updated_at = now()
  returning agents into result;
  return result;
end;
$$;
