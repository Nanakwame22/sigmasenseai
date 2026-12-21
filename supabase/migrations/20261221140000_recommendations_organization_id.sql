-- The app reads and writes recommendations by organization_id (dashboard count,
-- AIM overview, Action Center, Insight History, Reports, recommendationsEngine),
-- but the column never existed, so every such query returned HTTP 400.
--
-- 1. Add organization_id and backfill it from each author's membership.
-- 2. Let organization members see and work on their org's recommendations,
--    while keeping the existing "own rows" policies for legacy rows.
-- 3. Prevent inserting a recommendation into an org the user isn't in.

alter table public.recommendations
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

-- Backfill: each author's oldest membership (same rule as ss_get_org_membership).
update public.recommendations r
set organization_id = (
  select uo.organization_id
  from public.user_organizations uo
  where uo.user_id = r.user_id
  order by uo.created_at asc
  limit 1
)
where r.organization_id is null;

create index if not exists recommendations_organization_id_status_idx
  on public.recommendations (organization_id, status);

-- Org members can read and update their organization's recommendations.
drop policy if exists "recommendations_org_members_select" on public.recommendations;
create policy "recommendations_org_members_select" on public.recommendations
  for select to authenticated
  using (organization_id is not null and public.ss_is_org_member(organization_id));

drop policy if exists "recommendations_org_members_update" on public.recommendations;
create policy "recommendations_org_members_update" on public.recommendations
  for update to authenticated
  using (organization_id is not null and public.ss_is_org_member(organization_id))
  with check (organization_id is not null and public.ss_is_org_member(organization_id));

-- Inserts: still your own rows, and only into an org you belong to.
drop policy if exists "Users can insert own recommendations" on public.recommendations;
create policy "Users can insert own recommendations" on public.recommendations
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (organization_id is null or public.ss_is_org_member(organization_id))
  );
