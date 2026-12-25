-- Switch one agent on or off without touching the others.
--
-- The Agents page used to upsert the whole ai_settings.agents object from
-- its last-loaded copy, so two quick clicks overwrote each other and the
-- first switch was silently lost. This merges a single key in one statement.
-- Security invoker: the "ai_settings: admins change" policy still decides
-- who may do it.

create or replace function public.ss_set_agent_enabled(p_org uuid, p_agent text, p_on boolean)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  result jsonb;
begin
  if p_agent not in ('follow_through', 'triage', 'data_steward', 'project_copilot', 'early_warning', 'analyst') then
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

revoke all on function public.ss_set_agent_enabled(uuid, text, boolean) from public, anon;
grant execute on function public.ss_set_agent_enabled(uuid, text, boolean) to authenticated;
