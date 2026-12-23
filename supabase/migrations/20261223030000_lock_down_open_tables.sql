-- Close row-level security rules that checked nothing.
--
-- cpi_integration_configs: "true" for everyone, signed-out included. Anyone
--   with the public anon key could read the integration API keys (stored in
--   plain text) and change the configs.
-- cpi_models: any signed-in user could read, add or change any organization's
--   models, and the six shared models were edited by every customer at once.
-- alerts: anyone, signed-out included, could add alerts to any organization.
-- locations: any signed-in user could add locations to any organization.
--
-- Server code (edge functions, scheduler) uses the service role and is not
-- affected by any of this.

-- ── cpi_integration_configs ───────────────────────────────────────────────
drop policy if exists "Allow all authenticated writes" on public.cpi_integration_configs;
drop policy if exists "Allow all authenticated reads" on public.cpi_integration_configs;

-- One config per integration per organization (was one per integration overall).
alter table public.cpi_integration_configs drop constraint if exists cpi_integration_configs_integration_id_key;
alter table public.cpi_integration_configs
  add constraint cpi_integration_configs_org_integration_key unique nulls not distinct (organization_id, integration_id);

create policy "Members read their organization's integrations" on public.cpi_integration_configs
  for select to authenticated using (ss_is_org_member(organization_id));
create policy "Integration managers add integrations" on public.cpi_integration_configs
  for insert to authenticated with check (organization_id is not null and ss_can_manage_integrations(organization_id));
create policy "Integration managers change integrations" on public.cpi_integration_configs
  for update to authenticated using (ss_can_manage_integrations(organization_id))
  with check (organization_id is not null and ss_can_manage_integrations(organization_id));
create policy "Integration managers remove integrations" on public.cpi_integration_configs
  for delete to authenticated using (ss_can_manage_integrations(organization_id));

drop trigger if exists cpi_integration_configs_fill_org on public.cpi_integration_configs;
create trigger cpi_integration_configs_fill_org before insert on public.cpi_integration_configs
  for each row execute function public.ss_fill_org_from_caller();

-- ── cpi_models ────────────────────────────────────────────────────────────
drop policy if exists "Authenticated users can insert cpi_models" on public.cpi_models;
drop policy if exists "Authenticated users can read cpi_models" on public.cpi_models;
drop policy if exists "Authenticated users can update cpi_models" on public.cpi_models;

alter table public.cpi_models drop constraint if exists cpi_models_model_key_key;
alter table public.cpi_models
  add constraint cpi_models_org_model_key unique nulls not distinct (organization_id, model_key);

-- Rows without an organization are now templates: every organization gets
-- its own copy (keeping the learning so far) and new organizations get one
-- when they are created.
insert into public.cpi_models (organization_id, model_key, name, icon, category, accuracy, status, last_run_at,
  predictions, impact, description, features, run_count_today, prediction_confidence, alert_count,
  learn_count, last_learned_at)
select o.id, t.model_key, t.name, t.icon, t.category, t.accuracy, t.status, t.last_run_at,
  t.predictions, t.impact, t.description, t.features, 0, t.prediction_confidence, 0,
  t.learn_count, t.last_learned_at
from public.organizations o
cross join public.cpi_models t
where t.organization_id is null
on conflict (organization_id, model_key) do nothing;

create or replace function public.ss_seed_cpi_models()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.cpi_models (organization_id, model_key, name, icon, category, accuracy, status,
    predictions, impact, description, features, prediction_confidence)
  select new.id, t.model_key, t.name, t.icon, t.category, t.accuracy, t.status,
    t.predictions, t.impact, t.description, t.features, t.prediction_confidence
  from public.cpi_models t
  where t.organization_id is null
  on conflict (organization_id, model_key) do nothing;
  return new;
end;
$$;
revoke all on function public.ss_seed_cpi_models() from public, anon, authenticated;

drop trigger if exists organizations_seed_cpi_models on public.organizations;
create trigger organizations_seed_cpi_models after insert on public.organizations
  for each row execute function public.ss_seed_cpi_models();

create policy "Members read their organization's models" on public.cpi_models
  for select to authenticated using (ss_is_org_member(organization_id));
create policy "Members add models to their organization" on public.cpi_models
  for insert to authenticated with check (organization_id is not null and ss_is_org_member(organization_id));
create policy "Members change their organization's models" on public.cpi_models
  for update to authenticated using (ss_is_org_member(organization_id))
  with check (organization_id is not null and ss_is_org_member(organization_id));

drop trigger if exists cpi_models_fill_org on public.cpi_models;
create trigger cpi_models_fill_org before insert on public.cpi_models
  for each row execute function public.ss_fill_org_from_caller();

-- ── alerts ────────────────────────────────────────────────────────────────
drop policy if exists "System can insert alerts" on public.alerts;
create policy "Members add alerts to their organization" on public.alerts
  for insert to authenticated with check (ss_is_org_member(organization_id));

-- ── locations ─────────────────────────────────────────────────────────────
drop policy if exists "Enable Insert for authenticated users" on public.locations;
create policy "Members add locations to their organization" on public.locations
  for insert to authenticated with check (ss_is_org_member(organization_id));
