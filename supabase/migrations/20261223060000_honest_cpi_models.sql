-- CPI "intelligence models" were seeded with invented figures: accuracy and
-- confidence percentages, clinical outcome claims ("reduces code blue events
-- by ~38%"), sample predictions ("3 patients - deterioration risk > 7.5"),
-- inputs that are not used (weather, nursing notes, social determinants) and
-- activity counters. What actually runs is three rule-based hourly checks
-- plus two monitors shown on the CPI page. Describe exactly that.

alter table public.cpi_models alter column accuracy drop not null;

-- The lab check and the page look for 'lab-escalation'; the seed used
-- 'lab-bottleneck', so that card never updated.
update public.cpi_models set model_key = 'lab-escalation' where model_key = 'lab-bottleneck';

-- There is no patient deterioration model.
delete from public.cpi_models where model_key = 'deterioration';

-- Clear invented numbers on the built-in entries (templates and every
-- organization's copy). Custom models keep what their team entered.
update public.cpi_models
set accuracy = null,
    prediction_confidence = null,
    run_count_today = 0,
    alert_count = 0,
    learn_count = 0,
    last_learned_at = null,
    predictions = null,
    impact = null,
    status = case when status = 'paused' then 'paused' else 'running' end,
    updated_at = now()
where model_key in ('ed-surge', 'lab-escalation', 'readmission', 'bed-forecast', 'staffing-demand');

update public.cpi_models set
  name = 'ED Surge Check',
  description = 'Rule-based check, run every hour. Compares ED Wait Time with its target (30 minutes if none is set) and raises an alert when the risk index reaches 60 of 100, using readings from the last 24 hours.',
  features = '["ED Wait Time", "ED Census (optional)", "LWBS rate (optional)"]'::jsonb
where model_key = 'ed-surge';

update public.cpi_models set
  name = 'Critical Lab Escalation Check',
  description = 'Rule-based check, run every hour. Counts critical lab results not yet acknowledged and raises an alert when the lab risk index reaches 50 of 100, using readings from the last 24 hours.',
  features = '["Critical Labs Unacknowledged", "Lab Turnaround Time (optional)", "Pending Lab Results (optional)"]'::jsonb
where model_key = 'lab-escalation';

update public.cpi_models set
  name = 'Readmission Risk Check',
  description = 'Rule-based check, run every hour. Compares the Readmission Risk metric with its target and raises an alert when the risk index reaches 55 of 100, using readings from the last 24 hours.',
  features = '["Readmission Risk", "High Risk Patients (optional)", "Active Interventions (optional)"]'::jsonb
where model_key = 'readmission';

update public.cpi_models set
  name = 'Bed Availability Monitor',
  description = 'Scores Available Beds against its target (10 if none is set) for the CPI Command Center. It does not raise alerts.',
  features = '["Available Beds", "Occupied Beds", "Discharges Pending"]'::jsonb
where model_key = 'bed-forecast';

update public.cpi_models set
  name = 'Nurse Staffing Monitor',
  description = 'Scores Patients Per Nurse against its target (4 if none is set) for the CPI Command Center. It does not raise alerts.',
  features = '["Patients Per Nurse", "RN Coverage (optional)", "Open Shifts (optional)"]'::jsonb
where model_key = 'staffing-demand';

-- Resolving a decision case recorded "learning" by nudging accuracy up or
-- down. Rule-based checks do not learn; keep a count of resolved cases only.
create or replace function public.feed_model_learning(p_model_keys text[], p_accuracy_delta double precision)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;

  update cpi_models
  set learn_count     = learn_count + 1,
      last_learned_at = now(),
      updated_at      = now()
  where model_key = any(p_model_keys)
    and organization_id in (
      select uo.organization_id from user_organizations uo
      where uo.user_id = auth.uid() and coalesce(uo.status, 'active') = 'active'
    );
end;
$$;
revoke all on function public.feed_model_learning(text[], double precision) from public, anon;
grant execute on function public.feed_model_learning(text[], double precision) to authenticated, service_role;
