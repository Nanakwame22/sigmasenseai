-- Plan limits and the free trial.
--
-- Every organization gets 14 days of full (Professional-level) access from the
-- day it is created. After that it needs a live Stripe subscription
-- (active, trialing or past_due) or it becomes read-only: people can still
-- view everything, but signed-in users can't add or change data.
--
-- Limits per plan (matching the pricing page):
--   starter       5 seats, 10 active projects, no API keys or webhooks
--   professional  25 seats, unlimited projects, API access
--   enterprise    unlimited
-- Seats = active members + pending invitations. Projects = dmaic_projects
-- with status 'active'.
--
-- Service-role writes (scheduler, ETL, Stripe webhook) are never blocked.

-- 1. Trial and exemption columns ---------------------------------------------
alter table public.organizations
  add column if not exists trial_ends_at timestamptz not null default (now() + interval '14 days'),
  add column if not exists billing_exempt boolean not null default false;

comment on column public.organizations.trial_ends_at is 'End of the free trial. Only the service role can change it.';
comment on column public.organizations.billing_exempt is 'Internal or partner orgs with unlimited access and no subscription. Only the service role can change it.';

-- Existing organizations start their 14 days today rather than from creation.
update public.organizations set trial_ends_at = now() + interval '14 days';

-- Allow Stripe's "paused" status so webhook updates don't fail.
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check
  check (status = any (array['active','trialing','past_due','canceled','incomplete','incomplete_expired','unpaid','paused']));

-- 2. Who is calling? -----------------------------------------------------------
-- True for requests from the app's signed-in (or anonymous) users; false for
-- the service role, cron and direct database sessions.
create or replace function public.ss_is_app_user_request()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  ) in ('authenticated', 'anon');
$$;

-- Users can't extend their own trial or exempt themselves.
create or replace function public.ss_protect_org_billing_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.ss_is_app_user_request() then
    if tg_op = 'INSERT' then
      new.trial_ends_at := now() + interval '14 days';
      new.billing_exempt := false;
    else
      new.trial_ends_at := old.trial_ends_at;
      new.billing_exempt := old.billing_exempt;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ss_protect_org_billing_columns on public.organizations;
create trigger ss_protect_org_billing_columns
  before insert or update on public.organizations
  for each row execute function public.ss_protect_org_billing_columns();

-- 3. Entitlements ---------------------------------------------------------------
create or replace function public.ss_plan_limits(p_plan text)
returns table (seat_limit int, project_limit int, api_access boolean)
language sql
immutable
as $$
  select v.s, v.p, v.a from (values
    ('starter', 5, 10, false),
    ('professional', 25, null::int, true),
    ('enterprise', null::int, null::int, true)
  ) v(plan, s, p, a)
  where v.plan = p_plan
  union all
  select 25, null::int, true where p_plan not in ('starter', 'professional', 'enterprise');
$$;

-- Internal: the effective plan for an org, without membership checks.
create or replace function public.ss_org_plan_internal(p_org uuid)
returns table (
  source text,             -- 'exempt' | 'subscription' | 'trial' | 'expired'
  plan text,
  read_only boolean,
  seat_limit int,
  project_limit int,
  api_access boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_exempt boolean;
  v_trial_end timestamptz;
  v_plan text;
begin
  select o.billing_exempt, o.trial_ends_at into v_exempt, v_trial_end
  from public.organizations o where o.id = p_org;

  if not found then
    return query select 'expired'::text, null::text, false, null::int, null::int, true;
    return;
  end if;

  if v_exempt then
    return query select 'exempt'::text, 'enterprise'::text, false, null::int, null::int, true;
    return;
  end if;

  select s.plan into v_plan from public.subscriptions s
  where s.org_id = p_org and s.status in ('active', 'trialing', 'past_due');

  if v_plan is not null then
    return query select 'subscription'::text, v_plan, false, l.seat_limit, l.project_limit, l.api_access
      from public.ss_plan_limits(v_plan) l;
    return;
  end if;

  if v_trial_end > now() then
    return query select 'trial'::text, 'professional'::text, false, l.seat_limit, l.project_limit, l.api_access
      from public.ss_plan_limits('professional') l;
    return;
  end if;

  return query select 'expired'::text, null::text, true, 0, 0, false;
end;
$$;

revoke all on function public.ss_org_plan_internal(uuid) from public, anon, authenticated;

-- For the app: plan, limits, usage and dates. Members only.
create or replace function public.ss_org_entitlements(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
  sub record;
  v_trial_end timestamptz;
  v_seats int;
  v_projects int;
begin
  if public.ss_is_app_user_request() and not exists (
    select 1 from public.user_organizations uo
    where uo.organization_id = p_org and uo.user_id = auth.uid() and uo.status = 'active'
  ) then
    raise exception 'Not a member of this organization' using errcode = '42501';
  end if;

  select * into p from public.ss_org_plan_internal(p_org);
  select o.trial_ends_at into v_trial_end from public.organizations o where o.id = p_org;
  select s.status, s.trial_end, s.current_period_end, s.cancel_at_period_end, s.billing_period
    into sub from public.subscriptions s where s.org_id = p_org;

  select
    (select count(*) from public.user_organizations where organization_id = p_org and status = 'active')
    + (select count(*) from public.organization_invitations where organization_id = p_org and status = 'pending')
  into v_seats;
  select count(*) into v_projects from public.dmaic_projects where organization_id = p_org and status = 'active';

  return jsonb_build_object(
    'source', p.source,
    'plan', p.plan,
    'read_only', p.read_only,
    'seat_limit', p.seat_limit,
    'project_limit', p.project_limit,
    'api_access', p.api_access,
    'seats_used', v_seats,
    'projects_active', v_projects,
    'trial_ends_at', v_trial_end,
    'subscription_status', sub.status,
    'subscription_trial_end', sub.trial_end,
    'current_period_end', sub.current_period_end,
    'cancel_at_period_end', coalesce(sub.cancel_at_period_end, false),
    'billing_period', sub.billing_period
  );
end;
$$;

revoke all on function public.ss_org_entitlements(uuid) from public, anon;
grant execute on function public.ss_org_entitlements(uuid) to authenticated, service_role;

-- 4. Guards ------------------------------------------------------------------------
create or replace function public.ss_raise_plan(msg text)
returns void
language plpgsql
as $$
begin
  raise exception '%', msg using errcode = 'P0001', hint = 'plan_limit';
end;
$$;

-- Read-only after the trial: blocks app-user inserts, updates and deletes.
create or replace function public.ss_guard_read_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_read_only boolean;
begin
  if not public.ss_is_app_user_request() then
    return coalesce(new, old);
  end if;

  v_org := coalesce(
    (to_jsonb(coalesce(new, old)) ->> 'organization_id')::uuid,
    (to_jsonb(coalesce(new, old)) ->> 'org_id')::uuid
  );
  if v_org is null then
    return coalesce(new, old);
  end if;

  select read_only into v_read_only from public.ss_org_plan_internal(v_org);
  if v_read_only then
    perform public.ss_raise_plan('Your free trial has ended, so this workspace is read-only. Choose a plan on the Billing page to make changes.');
  end if;
  return coalesce(new, old);
end;
$$;

-- Seats on invitation: active members + pending invitations must stay within the plan.
create or replace function public.ss_guard_invitation_seats()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
  v_used int;
begin
  if not public.ss_is_app_user_request() or new.status is distinct from 'pending' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'pending' then
    return new;
  end if;

  select * into p from public.ss_org_plan_internal(new.organization_id);
  if p.read_only then
    perform public.ss_raise_plan('Your free trial has ended, so this workspace is read-only. Choose a plan on the Billing page to invite people.');
  end if;
  if p.seat_limit is null then
    return new;
  end if;

  select
    (select count(*) from public.user_organizations where organization_id = new.organization_id and status = 'active')
    + (select count(*) from public.organization_invitations
       where organization_id = new.organization_id and status = 'pending' and id <> new.id)
  into v_used;

  if v_used >= p.seat_limit then
    perform public.ss_raise_plan(format(
      'Your %s plan includes %s team members and all of them are in use (including pending invitations). Upgrade on the Billing page to add more.',
      initcap(p.plan), p.seat_limit));
  end if;
  return new;
end;
$$;

-- Seats on joining: only active members count here, because the invitation
-- already held the seat. The first member of a new org always gets in.
create or replace function public.ss_guard_member_seats()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
  v_used int;
begin
  if not public.ss_is_app_user_request() or coalesce(new.status, 'active') <> 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.status, 'active') = 'active' then
    return new;
  end if;

  select * into p from public.ss_org_plan_internal(new.organization_id);
  if p.seat_limit is null then
    return new;
  end if;

  select count(*) into v_used from public.user_organizations
  where organization_id = new.organization_id and status = 'active' and id <> new.id;

  if v_used > 0 and v_used >= greatest(p.seat_limit, 1) then
    perform public.ss_raise_plan(format(
      'This organization has reached its limit of %s team members. An admin can upgrade on the Billing page.',
      p.seat_limit));
  end if;
  return new;
end;
$$;

-- Active projects.
create or replace function public.ss_guard_active_projects()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
  v_used int;
begin
  if not public.ss_is_app_user_request() or new.status is distinct from 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;

  select * into p from public.ss_org_plan_internal(new.organization_id);
  if p.project_limit is null or p.read_only then
    return new; -- read-only is handled by ss_guard_read_only
  end if;

  select count(*) into v_used from public.dmaic_projects
  where organization_id = new.organization_id and status = 'active' and id <> new.id;

  if v_used >= p.project_limit then
    perform public.ss_raise_plan(format(
      'Your %s plan includes %s active projects. Complete or pause one, or upgrade on the Billing page.',
      initcap(p.plan), p.project_limit));
  end if;
  return new;
end;
$$;

-- API keys and webhooks.
create or replace function public.ss_guard_api_access()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
begin
  if not public.ss_is_app_user_request() then
    return new;
  end if;
  select * into p from public.ss_org_plan_internal(new.organization_id);
  if not p.read_only and not p.api_access then
    perform public.ss_raise_plan('API keys and webhooks are part of the Professional plan. Upgrade on the Billing page to use them.');
  end if;
  return new;
end;
$$;

revoke all on function public.ss_guard_read_only() from public, anon, authenticated;
revoke all on function public.ss_guard_invitation_seats() from public, anon, authenticated;
revoke all on function public.ss_guard_member_seats() from public, anon, authenticated;
revoke all on function public.ss_guard_active_projects() from public, anon, authenticated;
revoke all on function public.ss_guard_api_access() from public, anon, authenticated;

-- 5. Attach guards --------------------------------------------------------------------
drop trigger if exists zz_ss_guard_invitation_seats on public.organization_invitations;
create trigger zz_ss_guard_invitation_seats
  before insert or update of status on public.organization_invitations
  for each row execute function public.ss_guard_invitation_seats();

drop trigger if exists zz_ss_guard_member_seats on public.user_organizations;
create trigger zz_ss_guard_member_seats
  before insert or update of status on public.user_organizations
  for each row execute function public.ss_guard_member_seats();

drop trigger if exists zz_ss_guard_active_projects on public.dmaic_projects;
create trigger zz_ss_guard_active_projects
  before insert or update of status on public.dmaic_projects
  for each row execute function public.ss_guard_active_projects();

drop trigger if exists zz_ss_guard_api_access on public.api_keys;
create trigger zz_ss_guard_api_access
  before insert on public.api_keys
  for each row execute function public.ss_guard_api_access();

drop trigger if exists zz_ss_guard_api_access on public.webhooks;
create trigger zz_ss_guard_api_access
  before insert on public.webhooks
  for each row execute function public.ss_guard_api_access();

-- Read-only guard on every org-scoped table people edit. Logs, events,
-- memberships, invitations (own guard), alert preferences and billing are left out.
-- Named zz_ so it runs after triggers that fill organization_id.
do $$
declare
  t text;
  skip text[] := array[
    'subscriptions', 'audit_logs', 'phi_access_logs', 'ai_evaluation_events',
    'etl_ingestion_events', 'user_organizations', 'organization_invitations',
    'alert_preferences'
  ];
begin
  for t in
    select distinct c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public'
      and c.column_name = 'organization_id'
      and tb.table_type = 'BASE TABLE'
      and c.table_name <> all (skip)
  loop
    execute format('drop trigger if exists zz_ss_guard_read_only on public.%I', t);
    execute format(
      'create trigger zz_ss_guard_read_only before insert or update or delete on public.%I
         for each row execute function public.ss_guard_read_only()', t);
  end loop;
end $$;
