-- Scope the four shared CPI tables to an organization.
--
-- Today cpi_feed, cpi_decision_cases, cpi_domain_snapshots and
-- cpi_workflow_settings have no organization column: every org sees the same
-- rows, any signed-in user can edit them, and cpi_workflow_settings can be
-- read and updated by anyone, signed in or not.
--
-- After this: each row belongs to one organization and only its members can
-- read or write it. Existing rows (demo content, organization_id NULL) are
-- kept but become invisible to users; nothing is deleted.

------------------------------------------------------------------------------
-- 1. Organization column
------------------------------------------------------------------------------
alter table public.cpi_feed             add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table public.cpi_decision_cases   add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table public.cpi_domain_snapshots add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table public.cpi_workflow_settings add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

create index if not exists cpi_feed_org_created_idx           on public.cpi_feed (organization_id, created_at desc);
create index if not exists cpi_decision_cases_org_created_idx on public.cpi_decision_cases (organization_id, created_at desc);

-- One snapshot per domain and one setting per workflow, per organization
-- (previously one per domain / workflow for the whole system).
alter table public.cpi_domain_snapshots drop constraint if exists cpi_domain_snapshots_domain_id_key;
alter table public.cpi_workflow_settings drop constraint if exists cpi_workflow_settings_workflow_id_key;
create unique index if not exists cpi_domain_snapshots_org_domain_key on public.cpi_domain_snapshots (organization_id, domain_id);
create unique index if not exists cpi_workflow_settings_org_workflow_key on public.cpi_workflow_settings (organization_id, workflow_id);

------------------------------------------------------------------------------
-- 2. Fallback: an insert from a signed-in user that omits organization_id is
--    assigned to that user's organization (the app passes it explicitly; this
--    covers single-org users and older clients). Server-side inserts with the
--    service role must set it themselves.
------------------------------------------------------------------------------
create or replace function public.ss_fill_org_from_caller()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.organization_id is null and auth.uid() is not null then
    select uo.organization_id into new.organization_id
    from public.user_organizations uo
    where uo.user_id = auth.uid() and coalesce(uo.status, 'active') = 'active'
    order by uo.created_at
    limit 1;
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['cpi_feed', 'cpi_decision_cases', 'cpi_domain_snapshots', 'cpi_workflow_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_fill_org', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.ss_fill_org_from_caller()', t || '_fill_org', t);
  end loop;
end $$;

------------------------------------------------------------------------------
-- 3. Workflow settings: give every existing organization its own copy of the
--    seven workflows, using the current on/off choices. Run counters start at
--    zero (the shared rows held seeded demo counts).
------------------------------------------------------------------------------
insert into public.cpi_workflow_settings (organization_id, workflow_id, enabled, runs_today, last_run_at, updated_at)
select o.id, s.workflow_id, s.enabled, 0, null, now()
from public.organizations o
cross join public.cpi_workflow_settings s
where s.organization_id is null
on conflict (organization_id, workflow_id) do nothing;

------------------------------------------------------------------------------
-- 4. Access: organization members only. Replaces the open policies.
------------------------------------------------------------------------------
drop policy if exists cpi_feed_auth_insert on public.cpi_feed;
drop policy if exists cpi_feed_auth_select on public.cpi_feed;
drop policy if exists cpi_feed_auth_update on public.cpi_feed;
drop policy if exists cpi_decision_cases_auth_insert on public.cpi_decision_cases;
drop policy if exists cpi_decision_cases_auth_select on public.cpi_decision_cases;
drop policy if exists cpi_decision_cases_auth_update on public.cpi_decision_cases;
drop policy if exists cpi_domain_snapshots_auth_insert on public.cpi_domain_snapshots;
drop policy if exists cpi_domain_snapshots_auth_select on public.cpi_domain_snapshots;
drop policy if exists cpi_domain_snapshots_auth_update on public.cpi_domain_snapshots;
drop policy if exists "Public read cpi_workflow_settings" on public.cpi_workflow_settings;
drop policy if exists "Public update cpi_workflow_settings" on public.cpi_workflow_settings;

do $$
declare t text;
begin
  foreach t in array array['cpi_feed', 'cpi_decision_cases', 'cpi_domain_snapshots', 'cpi_workflow_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_org_members_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.ss_is_org_member(organization_id)) with check (public.ss_is_org_member(organization_id))',
      t || '_org_members_all', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

------------------------------------------------------------------------------
-- 5. New organizations get their own workflow settings, copied from the
--    original shared rows (kept with organization_id NULL as the template).
------------------------------------------------------------------------------
create or replace function public.ss_seed_cpi_workflow_settings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.cpi_workflow_settings (organization_id, workflow_id, enabled, runs_today, last_run_at, updated_at)
  select new.id, s.workflow_id, s.enabled, 0, null, now()
  from public.cpi_workflow_settings s
  where s.organization_id is null
  on conflict (organization_id, workflow_id) do nothing;
  return new;
end;
$$;

drop trigger if exists organizations_seed_cpi_workflow_settings on public.organizations;
create trigger organizations_seed_cpi_workflow_settings
  after insert on public.organizations
  for each row execute function public.ss_seed_cpi_workflow_settings();
