-- Schema the app already uses but the database never received.
-- Every change is additive (new nullable columns, new tables, new links);
-- nothing is dropped or rewritten. Each item lists the failure it fixes.

------------------------------------------------------------------------------
-- 1. Team memberships carry the person's details.
--    AuthContext writes these when an invitation is accepted, TeamPage reads
--    and edits them. Without them, accepting an invitation fails (invited
--    users never join) and member edits are rejected.
------------------------------------------------------------------------------
alter table public.user_organizations
  add column if not exists email          text,
  add column if not exists full_name      text,
  add column if not exists department     text,
  add column if not exists job_title      text,
  add column if not exists phone          text,
  add column if not exists avatar_url     text,
  add column if not exists status         text not null default 'active',
  add column if not exists last_active_at timestamptz,
  add column if not exists invited_at     timestamptz,
  add column if not exists invited_by     uuid references auth.users(id) on delete set null,
  add column if not exists joined_at      timestamptz;

do $$ begin
  alter table public.user_organizations
    add constraint user_organizations_status_check check (status in ('active', 'inactive', 'pending'));
exception when duplicate_object then null; end $$;

update public.user_organizations uo
set email     = coalesce(uo.email, u.email),
    full_name = coalesce(uo.full_name, p.full_name),
    joined_at = coalesce(uo.joined_at, uo.created_at)
from auth.users u
left join public.user_profiles p on p.id = u.id
where u.id = uo.user_id;

------------------------------------------------------------------------------
-- 2. AIM, Action Center and decision support read these values.
------------------------------------------------------------------------------
alter table public.dmaic_projects
  add column if not exists expected_savings numeric,
  add column if not exists owner_id uuid;

do $$ begin
  alter table public.dmaic_projects
    add constraint dmaic_projects_owner_id_fkey foreign key (owner_id) references public.user_profiles(id) on delete set null;
exception when duplicate_object then null; end $$;

update public.dmaic_projects d
set owner_id = coalesce(d.created_by, d.user_id)
where d.owner_id is null
  and exists (select 1 from public.user_profiles p where p.id = coalesce(d.created_by, d.user_id));

alter table public.kaizen_items
  add column if not exists estimated_savings numeric;

-- kaizen_items_submitted_by_fkey already exists but points at auth.users, so
-- PostgREST cannot embed user_profiles through it. Add a profile link under
-- its own name (code embeds user_profiles!kaizen_items_submitted_by_profile_fkey).
do $$ begin
  alter table public.kaizen_items
    add constraint kaizen_items_submitted_by_profile_fkey foreign key (submitted_by) references public.user_profiles(id) on delete set null;
exception when duplicate_object then null; end $$;

alter table public.action_items
  add column if not exists impact_score numeric;

-- Forecast accuracy as a percentage, derived from the stored error (MAPE).
alter table public.forecasts
  add column if not exists accuracy numeric;

create or replace function public.ss_forecast_accuracy_from_metrics()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  mape numeric;
begin
  if new.accuracy is null and new.accuracy_metrics ? 'mape' then
    begin
      mape := (new.accuracy_metrics ->> 'mape')::numeric;
      new.accuracy := round(greatest(0, least(100, 100 - mape)), 1);
    exception when others then
      null; -- non-numeric mape: leave accuracy empty
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists forecasts_set_accuracy on public.forecasts;
create trigger forecasts_set_accuracy
  before insert or update of accuracy_metrics, accuracy on public.forecasts
  for each row execute function public.ss_forecast_accuracy_from_metrics();

update public.forecasts set accuracy_metrics = accuracy_metrics
where accuracy is null and accuracy_metrics ? 'mape';

------------------------------------------------------------------------------
-- 3. Data quality results: the page saves executed_at and other code filters
--    by organization_id / checked_at. Saving a check result currently fails.
------------------------------------------------------------------------------
alter table public.data_quality_results
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade,
  add column if not exists checked_at  timestamptz not null default now(),
  add column if not exists executed_at timestamptz default now();

create or replace function public.ss_dq_result_fill_org()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.organization_id is null then
    select c.organization_id into new.organization_id
    from public.data_quality_checks c where c.id = new.check_id;
  end if;
  -- The page saves results without a status (required column). Derive it from
  -- the score using the page's own colour thresholds: >=95 passed, >=80 warning.
  if new.status is null then
    new.status := case
      when new.quality_score >= 95 then 'passed'
      when new.quality_score >= 80 then 'warning'
      else 'failed'
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists data_quality_results_fill_org on public.data_quality_results;
create trigger data_quality_results_fill_org
  before insert on public.data_quality_results
  for each row execute function public.ss_dq_result_fill_org();

update public.data_quality_results r
set organization_id = c.organization_id
from public.data_quality_checks c
where c.id = r.check_id and r.organization_id is null;

create index if not exists data_quality_results_org_checked_idx
  on public.data_quality_results (organization_id, checked_at desc);

------------------------------------------------------------------------------
-- 4. Knowledge Library (table never created; the page could not load or save).
------------------------------------------------------------------------------
create table if not exists public.knowledge_articles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  author_id       uuid references auth.users(id) on delete set null,
  title           text not null,
  content         text not null default '',
  category        text,
  tags            text[] not null default '{}',
  status          text not null default 'published' check (status in ('draft', 'published', 'archived')),
  views           integer not null default 0,
  helpful_count   integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists knowledge_articles_org_created_idx on public.knowledge_articles (organization_id, created_at desc);

------------------------------------------------------------------------------
-- 5. SOP Builder (tables never created; the page could not load or save).
------------------------------------------------------------------------------
create table if not exists public.sop_documents (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title           text not null,
  description     text,
  category        text,
  version         text not null default '1.0',
  status          text not null default 'draft' check (status in ('draft', 'review', 'approved', 'archived')),
  created_by      uuid references auth.users(id) on delete set null,
  approved_by     uuid references auth.users(id) on delete set null,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists sop_documents_org_created_idx on public.sop_documents (organization_id, created_at desc);

create table if not exists public.sop_sections (
  id          uuid primary key default gen_random_uuid(),
  sop_id      uuid not null references public.sop_documents(id) on delete cascade,
  title       text not null,
  content     text not null default '',
  order_index integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists sop_sections_sop_order_idx on public.sop_sections (sop_id, order_index);

drop trigger if exists set_knowledge_articles_updated_at on public.knowledge_articles;
create trigger set_knowledge_articles_updated_at before update on public.knowledge_articles
  for each row execute function public.ss_set_updated_at();
drop trigger if exists set_sop_documents_updated_at on public.sop_documents;
create trigger set_sop_documents_updated_at before update on public.sop_documents
  for each row execute function public.ss_set_updated_at();
drop trigger if exists set_sop_sections_updated_at on public.sop_sections;
create trigger set_sop_sections_updated_at before update on public.sop_sections
  for each row execute function public.ss_set_updated_at();

-- Access: members of the organization only (same model as the other tables).
alter table public.knowledge_articles enable row level security;
alter table public.sop_documents enable row level security;
alter table public.sop_sections enable row level security;

drop policy if exists knowledge_articles_org_members_all on public.knowledge_articles;
create policy knowledge_articles_org_members_all on public.knowledge_articles
  for all to authenticated
  using (public.ss_is_org_member(organization_id))
  with check (public.ss_is_org_member(organization_id));

drop policy if exists sop_documents_org_members_all on public.sop_documents;
create policy sop_documents_org_members_all on public.sop_documents
  for all to authenticated
  using (public.ss_is_org_member(organization_id))
  with check (public.ss_is_org_member(organization_id));

drop policy if exists sop_sections_org_members_all on public.sop_sections;
create policy sop_sections_org_members_all on public.sop_sections
  for all to authenticated
  using (exists (select 1 from public.sop_documents d where d.id = sop_sections.sop_id and public.ss_is_org_member(d.organization_id)))
  with check (exists (select 1 from public.sop_documents d where d.id = sop_sections.sop_id and public.ss_is_org_member(d.organization_id)));

revoke all on public.knowledge_articles, public.sop_documents, public.sop_sections from anon;
