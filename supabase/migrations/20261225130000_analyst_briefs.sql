-- Delegated analyst: questions members hand to the AI analyst, answered once
-- or on a schedule. The answer arrives in the agent inbox as a report.
--
-- Briefs only run while the organization has the analyst agent switched on
-- (ai_settings.agents.analyst) and has AI requests left today; each run
-- counts as one request. At most 10 active briefs per organization.

create table if not exists public.analyst_briefs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null default auth.uid(),
  question text not null check (char_length(btrim(question)) between 5 and 1000),
  cadence text not null default 'once' check (cadence in ('once', 'daily', 'weekly', 'monthly')),
  active boolean not null default true,
  next_run_at timestamptz default now(),
  last_run_at timestamptz,
  last_status text check (last_status in ('completed', 'failed', 'skipped')),
  last_error text,
  runs integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists analyst_briefs_due_idx on public.analyst_briefs (next_run_at) where active;
create index if not exists analyst_briefs_org_idx on public.analyst_briefs (organization_id, created_at desc);

alter table public.analyst_briefs enable row level security;

drop policy if exists "analyst_briefs: members read" on public.analyst_briefs;
create policy "analyst_briefs: members read" on public.analyst_briefs
  for select to authenticated using (public.ss_is_org_member(organization_id));

drop policy if exists "analyst_briefs: members add their own" on public.analyst_briefs;
create policy "analyst_briefs: members add their own" on public.analyst_briefs
  for insert to authenticated
  with check (public.ss_is_org_member(organization_id) and created_by = auth.uid());

drop policy if exists "analyst_briefs: author or admin changes" on public.analyst_briefs;
create policy "analyst_briefs: author or admin changes" on public.analyst_briefs
  for update to authenticated
  using (created_by = auth.uid() or public.ss_can_manage_integrations(organization_id))
  with check (created_by = auth.uid() or public.ss_can_manage_integrations(organization_id));

drop policy if exists "analyst_briefs: author or admin deletes" on public.analyst_briefs;
create policy "analyst_briefs: author or admin deletes" on public.analyst_briefs
  for delete to authenticated
  using (created_by = auth.uid() or public.ss_can_manage_integrations(organization_id));

-- Members may only edit the question, cadence and active flag; run
-- bookkeeping belongs to the scheduler (service role). Also caps active briefs.
create or replace function public.ss_analyst_brief_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.runs := 0; new.last_run_at := null; new.last_status := null; new.last_error := null;
      new.next_run_at := now();
    else
      new.organization_id := old.organization_id; new.created_by := old.created_by;
      new.runs := old.runs; new.last_run_at := old.last_run_at;
      new.last_status := old.last_status; new.last_error := old.last_error;
      -- Turning a brief back on, or changing what it asks, makes it due now.
      if (new.active and not old.active) or new.question is distinct from old.question or new.cadence is distinct from old.cadence then
        new.next_run_at := now();
      else
        new.next_run_at := old.next_run_at;
      end if;
    end if;
  end if;
  if new.active and (tg_op = 'INSERT' or not old.active) and (
    select count(*) from public.analyst_briefs b
    where b.organization_id = new.organization_id and b.active and b.id <> new.id
  ) >= 10 then
    raise exception 'Your organization already has 10 active analyst briefs. Pause or delete one first.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ss_analyst_brief_guard on public.analyst_briefs;
create trigger ss_analyst_brief_guard
  before insert or update on public.analyst_briefs
  for each row execute function public.ss_analyst_brief_guard();

revoke all on function public.ss_analyst_brief_guard() from public, anon, authenticated;
grant select, insert, update, delete on public.analyst_briefs to authenticated;

-- Run due briefs every hour (ai-assist checks the switch and the quota).
select cron.unschedule('sigmasense-analyst') where exists (select 1 from cron.job where jobname = 'sigmasense-analyst');
select cron.schedule(
  'sigmasense-analyst',
  '37 * * * *',
  $cron$
  select net.http_post(
    url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/ai-assist',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
    body := '{"action":"run_briefs"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);
