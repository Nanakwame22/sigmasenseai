-- Savings ledger: what a project's improvement is worth, so savings can be
-- validated against the data instead of typed in.
--
-- One value model per DMAIC project: the metric it moves, the date the
-- change went live, what one unit of improvement is worth per period, and
-- any one-off cost. The app compares the metric before and after that date
-- (the same significance test the agents use) and counts savings only when
-- the improvement is statistically real. Same roles as the projects
-- themselves: members read; admins, leaders and process owners manage.

create table if not exists public.savings_models (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.dmaic_projects(id) on delete cascade,
  metric_id uuid not null references public.metrics(id) on delete cascade,
  change_date date not null,
  value_per_unit numeric not null check (value_per_unit > 0 and value_per_unit < 1e12),
  value_period text not null default 'month' check (value_period in ('day', 'week', 'month', 'year')),
  one_time_cost numeric not null default 0 check (one_time_cost >= 0 and one_time_cost < 1e12),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  notes text check (char_length(notes) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id)
);

create index if not exists savings_models_org_idx on public.savings_models (organization_id);

drop trigger if exists savings_models_updated_at on public.savings_models;
create trigger savings_models_updated_at
  before update on public.savings_models
  for each row execute function public.ss_set_updated_at();

alter table public.savings_models enable row level security;

drop policy if exists "savings_models: members read" on public.savings_models;
create policy "savings_models: members read" on public.savings_models
  for select to authenticated using (public.ss_is_org_member(organization_id));

drop policy if exists "savings_models: project managers change" on public.savings_models;
create policy "savings_models: project managers change" on public.savings_models
  for all to authenticated
  using (organization_id in (
    select uo.organization_id from public.user_organizations uo
    where uo.user_id = auth.uid() and uo.role in ('admin', 'org_leader', 'process_owner')))
  with check (
    organization_id in (
      select uo.organization_id from public.user_organizations uo
      where uo.user_id = auth.uid() and uo.role in ('admin', 'org_leader', 'process_owner'))
    and exists (select 1 from public.dmaic_projects p where p.id = project_id and p.organization_id = savings_models.organization_id)
    and exists (select 1 from public.metrics m where m.id = metric_id and m.organization_id = savings_models.organization_id));

grant select, insert, update, delete on public.savings_models to authenticated;
