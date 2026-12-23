-- Operational health for uptime monitoring. Called by the ops-health edge
-- function (service role only); an outside checker (GitHub Actions) calls that
-- endpoint every few minutes and alerts when it is not 200.
--
-- A check fails when:
--   scheduler_recent   no scheduler run started in the last 12 minutes
--                      (it is scheduled every 5)
--   scheduler_stuck    a run has been "running" for more than 10 minutes
--   scheduler_errors   the last 3 finished runs all completed with errors
--   background_calls   in the last 15 minutes pg_net made no calls at all,
--                      or more than 3 returned 5xx / timed out
--   cron_jobs          a pg_cron job failed in the last 30 minutes
create or replace function public.ss_ops_health()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_last_start timestamptz;
  v_stuck int;
  v_recent_errors int;
  v_recent_finished int;
  v_calls int;
  v_bad_calls int;
  v_cron_failed int;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := true;
  v_pass boolean;
begin
  select max(started_at) into v_last_start from scheduler_runs;
  v_pass := v_last_start is not null and v_last_start > now() - interval '12 minutes';
  v_checks := v_checks || jsonb_build_object('scheduler_recent', jsonb_build_object(
    'ok', v_pass,
    'last_run_minutes_ago', case when v_last_start is null then null
                                 else round(extract(epoch from now() - v_last_start) / 60.0, 1) end));
  v_ok := v_ok and v_pass;

  select count(*) into v_stuck from scheduler_runs
   where status = 'running' and started_at < now() - interval '10 minutes'
     and started_at > now() - interval '2 hours';
  v_pass := v_stuck = 0;
  v_checks := v_checks || jsonb_build_object('scheduler_stuck', jsonb_build_object('ok', v_pass, 'stuck_runs', v_stuck));
  v_ok := v_ok and v_pass;

  select count(*) filter (where status = 'completed_with_errors'), count(*)
    into v_recent_errors, v_recent_finished
    from (select status from scheduler_runs where finished_at is not null order by started_at desc limit 3) r;
  v_pass := not (v_recent_finished = 3 and v_recent_errors = 3);
  v_checks := v_checks || jsonb_build_object('scheduler_errors', jsonb_build_object(
    'ok', v_pass, 'last_3_with_errors', v_recent_errors));
  v_ok := v_ok and v_pass;

  select count(*),
         count(*) filter (where timed_out or status_code is null or status_code >= 500)
    into v_calls, v_bad_calls
    from net._http_response
   where created > now() - interval '15 minutes';
  v_pass := v_calls > 0 and v_bad_calls <= 3;
  v_checks := v_checks || jsonb_build_object('background_calls', jsonb_build_object(
    'ok', v_pass, 'calls_15m', v_calls, 'failed_15m', v_bad_calls));
  v_ok := v_ok and v_pass;

  select count(*) into v_cron_failed
    from cron.job_run_details
   where status = 'failed' and start_time > now() - interval '30 minutes';
  v_pass := v_cron_failed = 0;
  v_checks := v_checks || jsonb_build_object('cron_jobs', jsonb_build_object('ok', v_pass, 'failed_30m', v_cron_failed));
  v_ok := v_ok and v_pass;

  return jsonb_build_object('ok', v_ok, 'checked_at', now(), 'checks', v_checks);
end;
$function$;

revoke all on function public.ss_ops_health() from public, anon, authenticated;
grant execute on function public.ss_ops_health() to service_role;

comment on function public.ss_ops_health() is
  'Operational health (scheduler, pg_net calls, cron). Service role only; exposed through the ops-health edge function.';
