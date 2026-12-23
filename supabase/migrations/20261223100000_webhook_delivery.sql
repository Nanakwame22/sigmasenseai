-- Webhooks that actually send.
--
-- Webhooks could be configured but nothing ever sent them. Now events go
-- into a delivery queue (webhook_deliveries) for every active webhook that
-- subscribes to them, and the deliver-webhooks edge function sends the queue
-- every minute: signed, logged in webhook_logs, retried with growing gaps up
-- to the webhook's retry count.
--
-- Events:
--   alert.triggered    an alert is raised
--   data.synced        readings are saved (one event per batch and source)
--   metric.created     a metric is added
--   metric.updated     a metric's name, unit or target changes
--   project.completed  an improvement project is marked completed
--   webhook.test       sent on demand from the API & Webhooks page

create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  webhook_id uuid not null references public.webhooks(id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists webhook_deliveries_due on public.webhook_deliveries (next_attempt_at) where status = 'pending';
create index if not exists webhook_deliveries_webhook on public.webhook_deliveries (webhook_id, created_at desc);
alter table public.webhook_deliveries enable row level security;
drop policy if exists "Members read their deliveries" on public.webhook_deliveries;
create policy "Members read their deliveries" on public.webhook_deliveries
  for select using (ss_is_org_member(organization_id));

-- Queue an event for every active webhook in the organization that wants it.
create or replace function public.ss_enqueue_webhook_event(p_org uuid, p_event text, p_data jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  insert into webhook_deliveries (organization_id, webhook_id, event, payload)
  select p_org, w.id, p_event,
         jsonb_build_object('event', p_event, 'created_at', now(), 'organization_id', p_org, 'data', coalesce(p_data, '{}'::jsonb))
  from webhooks w
  where w.organization_id = p_org
    and w.status = 'active'
    and coalesce(w.is_active, true)
    and p_event = any(coalesce(w.events, array[]::text[]));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.ss_enqueue_webhook_event(uuid, text, jsonb) from public, anon, authenticated;

-- ── Event triggers ──────────────────────────────────────────────────────────
create or replace function public.ss_webhook_alert_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.organization_id is not null then
    perform ss_enqueue_webhook_event(new.organization_id, 'alert.triggered', jsonb_build_object(
      'id', new.id, 'title', new.title, 'severity', new.severity, 'type', new.alert_type,
      'metric_id', new.metric_id, 'description', left(coalesce(new.description, ''), 1000), 'created_at', new.created_at));
  end if;
  return null;
end;
$$;
drop trigger if exists webhook_alert_event on public.alerts;
create trigger webhook_alert_event after insert on public.alerts
  for each row execute function public.ss_webhook_alert_event();

create or replace function public.ss_webhook_readings_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
begin
  for r in
    select n.organization_id, coalesce(n.source, 'unknown') as source, count(*) as readings,
           count(distinct n.metric_id) as metrics, min(n."timestamp") as first_at, max(n."timestamp") as last_at
    from new_rows n
    where n.organization_id is not null
    group by 1, 2
  loop
    perform ss_enqueue_webhook_event(r.organization_id, 'data.synced', jsonb_build_object(
      'source', r.source, 'readings', r.readings, 'metrics', r.metrics, 'first_at', r.first_at, 'last_at', r.last_at));
  end loop;
  return null;
end;
$$;
drop trigger if exists webhook_readings_event on public.metric_data;
create trigger webhook_readings_event after insert on public.metric_data
  referencing new table as new_rows
  for each statement execute function public.ss_webhook_readings_event();

create or replace function public.ss_webhook_metric_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.organization_id is null then return null; end if;
  if tg_op = 'INSERT' then
    perform ss_enqueue_webhook_event(new.organization_id, 'metric.created', jsonb_build_object(
      'id', new.id, 'name', new.name, 'unit', new.unit, 'target_value', new.target_value, 'category', new.category));
  elsif new.name is distinct from old.name or new.unit is distinct from old.unit or new.target_value is distinct from old.target_value then
    perform ss_enqueue_webhook_event(new.organization_id, 'metric.updated', jsonb_build_object(
      'id', new.id, 'name', new.name, 'unit', new.unit, 'target_value', new.target_value,
      'previous', jsonb_build_object('name', old.name, 'unit', old.unit, 'target_value', old.target_value)));
  end if;
  return null;
end;
$$;
drop trigger if exists webhook_metric_event on public.metrics;
create trigger webhook_metric_event after insert or update on public.metrics
  for each row execute function public.ss_webhook_metric_event();

create or replace function public.ss_webhook_project_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.organization_id is not null and new.status = 'completed' and old.status is distinct from 'completed' then
    perform ss_enqueue_webhook_event(new.organization_id, 'project.completed', jsonb_build_object(
      'id', new.id, 'name', new.name, 'phase', new.phase, 'expected_savings', new.expected_savings, 'completed_at', now()));
  end if;
  return null;
end;
$$;
drop trigger if exists webhook_project_event on public.dmaic_projects;
create trigger webhook_project_event after update on public.dmaic_projects
  for each row execute function public.ss_webhook_project_event();

revoke all on function public.ss_webhook_alert_event() from public, anon, authenticated;
revoke all on function public.ss_webhook_readings_event() from public, anon, authenticated;
revoke all on function public.ss_webhook_metric_event() from public, anon, authenticated;
revoke all on function public.ss_webhook_project_event() from public, anon, authenticated;

-- ── Delivery helpers ────────────────────────────────────────────────────────
-- Claim due deliveries for one run of deliver-webhooks. A claimed row is
-- pushed 5 minutes ahead so an overlapping run does not send it twice.
create or replace function public.ss_claim_webhook_deliveries(p_limit int default 50)
returns setof public.webhook_deliveries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  update webhook_deliveries d
  set next_attempt_at = now() + interval '5 minutes'
  where d.id in (
    select id from webhook_deliveries
    where status = 'pending' and next_attempt_at <= now()
    order by next_attempt_at
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  )
  returning d.*;
end;
$$;
revoke all on function public.ss_claim_webhook_deliveries(int) from public, anon, authenticated;
grant execute on function public.ss_claim_webhook_deliveries(int) to service_role;

-- "Send test" on the page: queue a test event for one webhook and run the
-- sender straight away instead of waiting for the next minute.
create or replace function public.ss_test_webhook(p_webhook uuid)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hook webhooks%rowtype;
  v_id uuid;
begin
  select * into v_hook from webhooks where id = p_webhook;
  if not found or auth.uid() is null or not ss_can_manage_integrations(v_hook.organization_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into webhook_deliveries (organization_id, webhook_id, event, payload)
  values (v_hook.organization_id, v_hook.id, 'webhook.test', jsonb_build_object(
    'event', 'webhook.test', 'created_at', now(), 'organization_id', v_hook.organization_id,
    'data', jsonb_build_object('message', 'Test delivery from SigmaSense', 'webhook', v_hook.name)))
  returning id into v_id;

  perform net.http_post(
    url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/deliver-webhooks',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
  return v_id;
end;
$$;
revoke all on function public.ss_test_webhook(uuid) from public, anon;
grant execute on function public.ss_test_webhook(uuid) to authenticated;

-- Send the queue every minute.
select cron.unschedule('sigmasense-deliver-webhooks') where exists (select 1 from cron.job where jobname = 'sigmasense-deliver-webhooks');
select cron.schedule('sigmasense-deliver-webhooks', '* * * * *', $cron$
  select net.http_post(
    url := 'https://znhfwyawhjdsxnluvbfc.supabase.co/functions/v1/deliver-webhooks',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-token', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$cron$);
