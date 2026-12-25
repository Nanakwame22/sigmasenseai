-- Reaching people: private notification settings, agent activity in the
-- summaries, and a real scheduled executive report.

-- 1. Notification settings are personal. Any member could read and change
--    any other member's settings (their alert email, phone number and Slack
--    webhook), so someone could redirect a colleague's alerts. Now each
--    person sees and changes only their own.
drop policy if exists "Users can manage org alert preferences" on public.alert_preferences;
drop policy if exists "Users can view org alert preferences" on public.alert_preferences;
drop policy if exists "Users can view own alert preferences" on public.alert_preferences;
drop policy if exists "Users can update own alert preferences" on public.alert_preferences;
drop policy if exists "Users can insert own alert preferences" on public.alert_preferences;
drop policy if exists "alert_preferences: own rows" on public.alert_preferences;
create policy "alert_preferences: own rows" on public.alert_preferences
  for all to authenticated
  using (user_id = auth.uid() and public.ss_is_org_member(organization_id))
  with check (user_id = auth.uid() and public.ss_is_org_member(organization_id));
alter table public.alert_preferences alter column user_id set default auth.uid();

-- Chat webhooks must be real Slack or Microsoft Teams addresses, so the
-- server never posts to anything else (private addresses included).
alter table public.alert_preferences drop constraint if exists alert_preferences_chat_webhook_check;
alter table public.alert_preferences add constraint alert_preferences_chat_webhook_check check (
  slack_webhook_url is null or slack_webhook_url = '' or slack_webhook_url ~ '^https://(hooks\.slack\.com|[a-z0-9-]+\.webhook\.office\.com|[a-z0-9.-]+\.logic\.azure\.com|[a-z0-9.-]+\.api\.powerplatform\.com)(:443)?/'
) not valid;

-- 2. Agent activity for the daily and weekly summaries.
create or replace function public.ss_digest_agents(p_org uuid, p_days integer)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  with since as (select now() - make_interval(days => greatest(1, least(p_days, 31))) as t)
  select jsonb_build_object(
    'waiting', (select count(*) from ai_investigation_actions a where a.organization_id = p_org and a.status = 'proposed'),
    'waiting_top', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('title', a.title, 'priority', a.priority, 'agent', coalesce(a.agent, 'investigator'), 'kind', a.kind) x
        from ai_investigation_actions a
        where a.organization_id = p_org and a.status = 'proposed'
        order by case a.priority when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, a.created_at desc
        limit 5) t), '[]'::jsonb),
    'filed', (select count(*) from ai_investigation_actions a, since where a.organization_id = p_org and a.created_at >= since.t),
    'approved', (select count(*) from ai_investigation_actions a, since
                 where a.organization_id = p_org and a.status = 'approved' and a.kind <> 'notice' and a.decided_at >= since.t),
    'reports', (select count(*) from ai_investigation_actions a, since
                where a.organization_id = p_org and a.agent = 'analyst' and a.created_at >= since.t)
  );
$$;
revoke all on function public.ss_digest_agents(uuid, integer) from public, anon, authenticated;

-- 3. Executive report: a summary emailed weekly or monthly to the people an
--    admin or leader chooses (they need not have SigmaSense accounts). At
--    most 20 recipients per workspace. last_sent_key stops double sends.
create table if not exists public.report_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly')),
  active boolean not null default true,
  last_sent_key text,
  last_sent_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

alter table public.report_subscriptions enable row level security;

drop policy if exists "report_subscriptions: leaders manage" on public.report_subscriptions;
create policy "report_subscriptions: leaders manage" on public.report_subscriptions
  for all to authenticated
  using (organization_id in (select uo.organization_id from public.user_organizations uo
                             where uo.user_id = auth.uid() and uo.role in ('admin', 'org_leader')))
  with check (organization_id in (select uo.organization_id from public.user_organizations uo
                                  where uo.user_id = auth.uid() and uo.role in ('admin', 'org_leader')));

create or replace function public.ss_report_subscription_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if (select count(*) from public.report_subscriptions r where r.organization_id = new.organization_id and r.id <> new.id) >= 20 then
    raise exception 'A workspace can send the executive report to at most 20 people.' using errcode = 'P0001';
  end if;
  new.email := lower(btrim(new.email));
  if auth.uid() is not null then
    new.last_sent_key := null;
    new.last_sent_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.ss_report_subscription_limit() from public, anon, authenticated;
drop trigger if exists ss_report_subscription_limit on public.report_subscriptions;
create trigger ss_report_subscription_limit
  before insert on public.report_subscriptions
  for each row execute function public.ss_report_subscription_limit();

grant select, insert, update, delete on public.report_subscriptions to authenticated;
