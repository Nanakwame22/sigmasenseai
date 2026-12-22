-- Control plan: what is monitored, how often, by whom, the reaction limits and
-- what to do when they are crossed. One row per controlled variable.

create table if not exists public.control_plan_items (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations(id) on delete cascade,
  metric_id             uuid references public.metrics(id) on delete set null,
  variable              text not null check (length(trim(variable)) > 0),
  measurement_frequency text,
  owner                 text,
  lower_limit           double precision,
  upper_limit           double precision,
  reaction_plan         text,
  audit_frequency       text,
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint control_plan_limits_order check (lower_limit is null or upper_limit is null or lower_limit <= upper_limit)
);

create index if not exists control_plan_items_org_idx on public.control_plan_items (organization_id, created_at);

drop trigger if exists control_plan_items_updated_at on public.control_plan_items;
create trigger control_plan_items_updated_at
  before update on public.control_plan_items
  for each row execute function public.ss_set_updated_at();

alter table public.control_plan_items enable row level security;

-- Any member of the organization can read and maintain its control plan.
create policy "Members can view control plan"
  on public.control_plan_items for select to authenticated
  using (organization_id in (select organization_id from public.user_organizations where user_id = (select auth.uid())));

create policy "Members can add to control plan"
  on public.control_plan_items for insert to authenticated
  with check (organization_id in (select organization_id from public.user_organizations where user_id = (select auth.uid())));

create policy "Members can update control plan"
  on public.control_plan_items for update to authenticated
  using (organization_id in (select organization_id from public.user_organizations where user_id = (select auth.uid())))
  with check (organization_id in (select organization_id from public.user_organizations where user_id = (select auth.uid())));

create policy "Members can delete from control plan"
  on public.control_plan_items for delete to authenticated
  using (organization_id in (select organization_id from public.user_organizations where user_id = (select auth.uid())));

grant select, insert, update, delete on public.control_plan_items to authenticated;
