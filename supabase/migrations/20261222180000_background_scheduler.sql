-- Background scheduler: pg_cron calls the scheduler-tick edge function every
-- 5 minutes. The call carries a random token kept in Supabase Vault; the
-- function checks it with ss_scheduler_token_ok(). Nothing secret is stored
-- in code or in this migration.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One row per tick: what ran, what was found, what was delivered.
create table if not exists public.scheduler_runs (
  id          uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running' check (status in ('running', 'completed', 'completed_with_errors')),
  summary     jsonb not null default '{}'::jsonb
);
create index if not exists scheduler_runs_started_idx on public.scheduler_runs (started_at desc);
alter table public.scheduler_runs enable row level security;  -- service role only; no user policies
revoke all on public.scheduler_runs from anon, authenticated;

-- Random token, generated in the database.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'scheduler_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'scheduler_token', 'pg_cron -> scheduler-tick');
  end if;
end $$;

create or replace function public.ss_scheduler_token_ok(token text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'scheduler_token' and decrypted_secret = token);
$$;
revoke all on function public.ss_scheduler_token_ok(text) from public, anon, authenticated;
grant execute on function public.ss_scheduler_token_ok(text) to service_role;

-- Keep 30 days of tick history.
create or replace function public.ss_prune_scheduler_runs()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.scheduler_runs where started_at < now() - interval '30 days';
$$;
revoke all on function public.ss_prune_scheduler_runs() from public, anon, authenticated;

-- Schedule (applied separately once the functions were deployed).
select cron.unschedule(jobid) from cron.job where jobname in ('sigmasense-scheduler-tick', 'sigmasense-prune-scheduler-runs');
select cron.schedule(
  'sigmasense-scheduler-tick',
  '*/5 * * * *',
  $$select net.http_post(
      url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/scheduler-tick',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );$$
);
select cron.schedule('sigmasense-prune-scheduler-runs', '17 3 * * *', $$select public.ss_prune_scheduler_runs();$$);
