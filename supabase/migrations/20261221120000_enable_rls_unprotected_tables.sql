-- Enable Row Level Security on the 16 public tables that were fully exposed
-- to the anon/authenticated roles, and scope every row to its organization.
--
-- Access model (matches the existing `alerts` table policies):
--   * Only signed-in users (role `authenticated`) get any access; `anon` gets none.
--   * A user can read and write rows whose organization they belong to
--     (public.ss_is_org_member, an existing SECURITY DEFINER helper).
--   * Child tables without organization_id inherit access from their parent row.
--   * service_role (edge functions) bypasses RLS as before.
--
-- Writes are deliberately NOT restricted by role: background bridges
-- (aimIntegration, cpiMetricsBridge, oracleIngestionBridge) insert rows from
-- whichever member is signed in, including viewers.

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. organizations
--    Policies already exist; RLS was just switched off. Onboarding does
--    insert(...).select() BEFORE the user_organizations row exists, so the
--    creator needs to be able to read back the row they just created.
-- ─────────────────────────────────────────────────────────────────────────
alter table public.organizations
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;

drop policy if exists "organizations_creator_can_read" on public.organizations;
create policy "organizations_creator_can_read" on public.organizations
  for select to authenticated
  using (created_by = auth.uid());

-- Remove duplicate INSERT policies (5 identical `with check (true)` copies) — keep one.
drop policy if exists "allow_authenticated_insert_organizations" on public.organizations;
drop policy if exists "authenticated_users_can_insert_organizations" on public.organizations;
drop policy if exists "enable_insert_for_authenticated" on public.organizations;
drop policy if exists "users_insert_organizations" on public.organizations;
-- Remove duplicate SELECT policy (same as "Users can view their organizations").
drop policy if exists "Enable Read for organization members" on public.organizations;

alter table public.organizations enable row level security;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Tables with organization_id → member of that org
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'forecasts', 'anomalies', 'what_if_scenarios', 'clustering_analyses',
    'classification_models', 'automation_rules', 'pm_automation_rules',
    'pm_projects', 'pm_tasks', 'kpis', 'etl_ingestion_events'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_org_members_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.ss_is_org_member(organization_id))
         with check (public.ss_is_org_member(organization_id))',
      t || '_org_members_all', t
    );
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. Child tables → access follows the parent row
-- ─────────────────────────────────────────────────────────────────────────

-- automation_executions → automation_rules
alter table public.automation_executions enable row level security;
drop policy if exists "automation_executions_org_members_all" on public.automation_executions;
create policy "automation_executions_org_members_all" on public.automation_executions
  for all to authenticated
  using (exists (select 1 from public.automation_rules r
                 where r.id = automation_executions.rule_id
                   and public.ss_is_org_member(r.organization_id)))
  with check (exists (select 1 from public.automation_rules r
                      where r.id = automation_executions.rule_id
                        and public.ss_is_org_member(r.organization_id)));

-- scorecard_kpis → kpi_scorecards
alter table public.scorecard_kpis enable row level security;
drop policy if exists "scorecard_kpis_org_members_all" on public.scorecard_kpis;
create policy "scorecard_kpis_org_members_all" on public.scorecard_kpis
  for all to authenticated
  using (exists (select 1 from public.kpi_scorecards s
                 where s.id = scorecard_kpis.scorecard_id
                   and public.ss_is_org_member(s.organization_id)))
  with check (exists (select 1 from public.kpi_scorecards s
                      where s.id = scorecard_kpis.scorecard_id
                        and public.ss_is_org_member(s.organization_id)));

-- pm_comments → pm_tasks
alter table public.pm_comments enable row level security;
drop policy if exists "pm_comments_org_members_all" on public.pm_comments;
create policy "pm_comments_org_members_all" on public.pm_comments
  for all to authenticated
  using (exists (select 1 from public.pm_tasks t
                 where t.id = pm_comments.task_id
                   and public.ss_is_org_member(t.organization_id)))
  with check (exists (select 1 from public.pm_tasks t
                      where t.id = pm_comments.task_id
                        and public.ss_is_org_member(t.organization_id)));

-- pm_attachments → pm_projects
alter table public.pm_attachments enable row level security;
drop policy if exists "pm_attachments_org_members_all" on public.pm_attachments;
create policy "pm_attachments_org_members_all" on public.pm_attachments
  for all to authenticated
  using (exists (select 1 from public.pm_projects p
                 where p.id = pm_attachments.project_id
                   and public.ss_is_org_member(p.organization_id)))
  with check (exists (select 1 from public.pm_projects p
                      where p.id = pm_attachments.project_id
                        and public.ss_is_org_member(p.organization_id)));

commit;
