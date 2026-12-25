-- Shared foundation for SigmaSense's AI agents.
--
-- The investigation agent already records its runs in ai_investigations and
-- its proposals in ai_investigation_actions, where nothing happens until a
-- member approves. Every agent now uses the same two tables:
--
--   ai_investigations.agent          which agent ran (the run log)
--   ai_investigation_actions.agent   which agent proposed it (the inbox)
--     .payload       details the approval needs (e.g. the action item to reopen)
--     .subject_table / subject_id    what the proposal is about
--     .dedupe_key    stops an agent proposing the same thing twice
--   kind 'notice'    information only (approve = "got it"); nothing changes
--   kind 'reopen_action_item'   reopen an item whose fix did not work
--   ai_settings.agents   per-agent switch, e.g. {"follow_through": true}
--
-- action_items.completed_at is now filled in when an item is completed (it
-- was never set), so the follow-through agent can tell when a fix landed.

alter table public.ai_investigations add column if not exists agent text not null default 'investigator';
alter table public.ai_investigations drop constraint if exists ai_investigations_agent_check;
alter table public.ai_investigations add constraint ai_investigations_agent_check check (agent in (
  'investigator', 'follow_through', 'triage', 'data_steward', 'project_copilot', 'early_warning', 'analyst'
));
alter table public.ai_investigations drop constraint if exists ai_investigations_trigger_check;
alter table public.ai_investigations add constraint ai_investigations_trigger_check check (trigger in ('manual', 'auto', 'scheduled'));
create index if not exists ai_investigations_org_agent on public.ai_investigations (organization_id, agent, created_at desc);

alter table public.ai_investigation_actions add column if not exists agent text not null default 'investigator';
alter table public.ai_investigation_actions add column if not exists payload jsonb not null default '{}'::jsonb;
alter table public.ai_investigation_actions add column if not exists subject_table text;
alter table public.ai_investigation_actions add column if not exists subject_id uuid;
alter table public.ai_investigation_actions add column if not exists dedupe_key text;
alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_kind_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_kind_check check (kind in (
  'create_action_item', 'start_root_cause', 'acknowledge_alert', 'reopen_action_item', 'notice'
));
create unique index if not exists ai_investigation_actions_dedupe
  on public.ai_investigation_actions (organization_id, dedupe_key) where dedupe_key is not null;
create index if not exists ai_investigation_actions_inbox
  on public.ai_investigation_actions (organization_id, status, created_at desc);

-- Follow-through only reads data and writes inbox items, and uses no AI
-- requests, so it starts switched on. The others start off.
alter table public.ai_settings add column if not exists agents jsonb not null default '{"follow_through": true}'::jsonb;

create or replace function public.ss_action_item_completed_at()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    new.completed_at := coalesce(new.completed_at, now());
  elsif new.status <> 'completed' and tg_op = 'UPDATE' and old.status = 'completed' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists ss_action_item_completed_at on public.action_items;
create trigger ss_action_item_completed_at
  before insert or update of status on public.action_items
  for each row execute function public.ss_action_item_completed_at();

-- Scheduled agents: every hour the scheduler asks run-agents to go through
-- each organization that has at least one agent switched on.
select cron.unschedule('sigmasense-agents')
 where exists (select 1 from cron.job where jobname = 'sigmasense-agents');
select cron.schedule(
  'sigmasense-agents',
  '7 * * * *',
  $cron$
  select net.http_post(
    url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/run-agents',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);
