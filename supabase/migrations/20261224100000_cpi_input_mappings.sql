-- Which of an organization's own metrics feeds each CPI input.
--
-- The CPI page scores its domains from eight inputs (ED wait time, beds,
-- staffing load, readmission risk, ...). Without a mapping it looks for a
-- metric with the exact standard name ("ED Wait Time"), so a workspace whose
-- metrics are named differently saw "No data" everywhere. An admin now picks
-- the metric for each input here, and says how its values are reported when
-- the unit differs (minutes vs hours, percent vs a 0-1 fraction): `scale`
-- converts the metric's values into the input's unit.

create table if not exists public.cpi_input_mappings (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  input_key text not null check (input_key in (
    'ED Wait Time', 'Available Beds', 'Occupied Beds', 'Patients Per Nurse',
    'Readmission Risk', 'Discharges Pending', 'LOS Average Hours', 'Critical Labs Unacknowledged'
  )),
  metric_id uuid not null references public.metrics(id) on delete cascade,
  scale numeric not null default 1 check (scale > 0),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (organization_id, input_key)
);

create index if not exists cpi_input_mappings_metric_idx on public.cpi_input_mappings(metric_id);

alter table public.cpi_input_mappings enable row level security;

drop policy if exists "cpi_input_mappings: members read" on public.cpi_input_mappings;
create policy "cpi_input_mappings: members read" on public.cpi_input_mappings
  for select to authenticated using (public.ss_is_org_member(organization_id));

drop policy if exists "cpi_input_mappings: admins change" on public.cpi_input_mappings;
create policy "cpi_input_mappings: admins change" on public.cpi_input_mappings
  for all to authenticated
  using (public.ss_can_manage_integrations(organization_id))
  with check (public.ss_can_manage_integrations(organization_id));

-- The mapped metric must belong to the same organization, and the row records
-- who changed it and when.
create or replace function public.ss_cpi_input_mapping_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not exists (
    select 1 from public.metrics m
    where m.id = new.metric_id and m.organization_id = new.organization_id
  ) then
    raise exception 'That metric belongs to a different organization.' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

drop trigger if exists ss_cpi_input_mapping_guard on public.cpi_input_mappings;
create trigger ss_cpi_input_mapping_guard
  before insert or update on public.cpi_input_mappings
  for each row execute function public.ss_cpi_input_mapping_guard();

revoke all on function public.ss_cpi_input_mapping_guard() from public, anon, authenticated;
grant select, insert, update, delete on public.cpi_input_mappings to authenticated;
