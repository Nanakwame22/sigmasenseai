-- Investigation agent. When asked (or automatically for new high and
-- critical alerts, if the organization turns that on), the ai-assist edge
-- function runs an agent that looks through the alert's metric history,
-- related metrics, data quality, past alerts and open actions, writes a
-- root-cause report, and proposes actions. Proposals do nothing until a member
-- approves them; the approved change then runs with that member's own
-- permissions.
--
--   ai_investigations          one row per run: live steps, final report
--   ai_investigation_actions   proposed actions and who approved/dismissed them
--   ai_settings.auto_investigate   run automatically on new high/critical alerts

alter table public.ai_settings add column if not exists auto_investigate boolean not null default false;

create table if not exists public.ai_investigations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  alert_id uuid references public.alerts(id) on delete set null,
  metric_id uuid references public.metrics(id) on delete set null,
  trigger text not null default 'manual' check (trigger in ('manual', 'auto')),
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  steps jsonb not null default '[]'::jsonb,
  report jsonb,
  error text,
  model text,
  cost_usd numeric(10, 5) not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists ai_investigations_alert on public.ai_investigations (alert_id, created_at desc);
create index if not exists ai_investigations_org on public.ai_investigations (organization_id, created_at desc);
alter table public.ai_investigations enable row level security;

drop policy if exists "ai_investigations: members read" on public.ai_investigations;
create policy "ai_investigations: members read" on public.ai_investigations
  for select to authenticated using (public.ss_is_org_member(organization_id));

create table if not exists public.ai_investigation_actions (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.ai_investigations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('create_action_item', 'start_root_cause', 'acknowledge_alert')),
  title text not null,
  description text not null default '',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  rationale text not null default '',
  due_in_days integer,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'dismissed', 'failed')),
  result_table text,
  result_id uuid,
  error text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ai_investigation_actions_inv on public.ai_investigation_actions (investigation_id);
alter table public.ai_investigation_actions enable row level security;

-- Members can see proposals; only the edge function writes them, after it has
-- carried out (or dismissed) the action for a signed-in member.
drop policy if exists "ai_investigation_actions: members read" on public.ai_investigation_actions;
create policy "ai_investigation_actions: members read" on public.ai_investigation_actions
  for select to authenticated using (public.ss_is_org_member(organization_id));

-- Automatic investigations: every 10 minutes the scheduler asks ai-assist to
-- pick up new high/critical alerts in organizations that turned it on.
select cron.unschedule('sigmasense-auto-investigate')
 where exists (select 1 from cron.job where jobname = 'sigmasense-auto-investigate');
select cron.schedule(
  'sigmasense-auto-investigate',
  '*/10 * * * *',
  $cron$
  select net.http_post(
    url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/ai-assist',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
    body := '{"action":"auto_investigate"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $cron$
);
