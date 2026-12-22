-- Columns the app already writes but the database never received.
-- Each write below was rejected by the database ("column does not exist"),
-- so the action silently failed in the app. Additive only: new nullable
-- columns (or with defaults); nothing is dropped or rewritten.

------------------------------------------------------------------------------
-- Data Integration upload → uploaded_files (also read by Data Quality,
-- Classification and the analyze-file-quality function). Every upload's
-- insert failed, so uploaded files never reached those screens.
------------------------------------------------------------------------------
alter table public.uploaded_files
  add column if not exists uploaded_by  uuid references auth.users(id) on delete set null,
  add column if not exists storage_path text,
  add column if not exists data_preview jsonb,
  add column if not exists column_names text[],
  add column if not exists row_count    integer,
  add column if not exists uploaded_at  timestamptz not null default now();

update public.uploaded_files
set uploaded_at = created_at,
    uploaded_by = coalesce(uploaded_by, user_id),
    row_count   = coalesce(row_count, record_count);

create index if not exists uploaded_files_org_uploaded_idx
  on public.uploaded_files (organization_id, uploaded_at desc);

------------------------------------------------------------------------------
-- Root Cause: creating an analysis and every later save (status, causes,
-- categories, actions) failed.
------------------------------------------------------------------------------
alter table public.root_cause_analyses
  add column if not exists tags             text[] not null default '{}',
  add column if not exists team_members     text[] not null default '{}',
  add column if not exists impact_score     numeric,
  add column if not exists effort_score     numeric,
  add column if not exists financial_impact text,
  add column if not exists updated_at       timestamptz not null default now();

update public.root_cause_analyses set updated_at = created_at where created_at is not null;

drop trigger if exists set_root_cause_analyses_updated_at on public.root_cause_analyses;
create trigger set_root_cause_analyses_updated_at before update on public.root_cause_analyses
  for each row execute function public.ss_set_updated_at();

-- Root Cause actions copied into the Action Center.
alter table public.action_items
  add column if not exists assignee    text,
  add column if not exists source_type text,
  add column if not exists source_id   uuid,
  add column if not exists metadata    jsonb not null default '{}'::jsonb;

create index if not exists action_items_source_idx on public.action_items (source_id);

------------------------------------------------------------------------------
-- API & Webhooks: creating and toggling keys and webhooks failed.
------------------------------------------------------------------------------
alter table public.api_keys
  add column if not exists status text not null default 'active';
update public.api_keys set status = case when is_active is false then 'inactive' else 'active' end;

alter table public.webhooks
  add column if not exists status      text not null default 'active',
  add column if not exists retry_count integer not null default 3,
  add column if not exists timeout     integer not null default 30;
update public.webhooks set status = case when is_active is false then 'inactive' else 'active' end;

-- Keep the old flag and the new status in step, whichever the app writes.
create or replace function public.ss_sync_status_is_active()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.is_active := (new.status = 'active');
  elsif tg_op = 'UPDATE' and new.is_active is distinct from old.is_active then
    new.status := case when new.is_active then 'active' else 'inactive' end;
  elsif tg_op = 'INSERT' then
    new.is_active := (coalesce(new.status, 'active') = 'active');
  end if;
  return new;
end;
$$;

drop trigger if exists api_keys_sync_status on public.api_keys;
create trigger api_keys_sync_status before insert or update on public.api_keys
  for each row execute function public.ss_sync_status_is_active();
drop trigger if exists webhooks_sync_status on public.webhooks;
create trigger webhooks_sync_status before insert or update on public.webhooks
  for each row execute function public.ss_sync_status_is_active();

------------------------------------------------------------------------------
-- Other failing saves.
------------------------------------------------------------------------------
-- Automation Rules: recording a rule run.
alter table public.automation_executions
  add column if not exists action_result  jsonb,
  add column if not exists execution_time integer;

-- DMAIC: closing a project.
alter table public.dmaic_projects
  add column if not exists completion_date timestamptz,
  add column if not exists closure_data    jsonb;

-- Data Quality: creating a check.
alter table public.data_quality_checks
  add column if not exists check_name text,
  add column if not exists threshold  numeric;

-- What-If: saving a scenario.
alter table public.what_if_scenarios
  add column if not exists tags             text[] not null default '{}',
  add column if not exists confidence_level numeric,
  add column if not exists risk_assessment  jsonb;

-- Define hub: saving CTQ baselines and financial impact to KPIs / metrics.
alter table public.kpis
  add column if not exists baseline_value   numeric,
  add column if not exists financial_impact jsonb;
alter table public.metrics
  add column if not exists baseline_value   numeric,
  add column if not exists financial_impact jsonb,
  add column if not exists updated_at       timestamptz not null default now();
update public.metrics set updated_at = created_at where created_at is not null;

-- AIM Reports: saving report delivery preferences.
alter table public.alert_preferences
  add column if not exists metadata jsonb not null default '{}'::jsonb;

drop trigger if exists set_metrics_updated_at on public.metrics;
create trigger set_metrics_updated_at before update on public.metrics
  for each row execute function public.ss_set_updated_at();
