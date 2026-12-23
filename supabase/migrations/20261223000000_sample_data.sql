-- One-click sample data for new workspaces, and the checklist's progress counts.
--
-- Sample rows are marked so they can be removed cleanly and never count as
-- real progress:
--   data_sources.config->>'sample' = 'true'
--   metrics.tags contains 'sample'   (metric_data goes with it via cascade)
--   dmaic_projects.project_data->>'sample' = 'true'
--
-- The functions run as definer but the plan guards still apply, because the
-- caller's JWT claims are still set (read-only workspaces can't load samples).

create or replace function public.ss_require_org_member(p_org uuid, p_admin boolean default false)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from user_organizations uo
    where uo.user_id = auth.uid()
      and uo.organization_id = p_org
      and coalesce(uo.status, 'active') = 'active'
      and (not p_admin or lower(coalesce(uo.role, '')) in ('owner', 'admin'))
  ) then
    raise exception 'Not allowed for this workspace' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.ss_require_org_member(uuid, boolean) from public, anon;
grant execute on function public.ss_require_org_member(uuid, boolean) to authenticated;

-- Progress for the getting-started checklist, ignoring sample rows.
create or replace function public.ss_onboarding_status(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform ss_require_org_member(p_org);
  return jsonb_build_object(
    'data_sources',
      (select count(*) from data_sources d
        where d.organization_id = p_org and coalesce(d.config->>'sample', '') <> 'true')
      + (select count(*) from uploaded_files u where u.organization_id = p_org),
    'metrics',
      (select count(*) from metrics m
        where m.organization_id = p_org and not coalesce(m.tags @> array['sample'], false)),
    'projects',
      (select count(*) from dmaic_projects p
        where p.organization_id = p_org and coalesce(p.project_data->>'sample', '') <> 'true'),
    'alert_preferences',
      (select count(*) from alert_preferences a where a.organization_id = p_org and a.user_id = auth.uid()),
    'members',
      (select count(*) from user_organizations uo
        where uo.organization_id = p_org and coalesce(uo.status, 'active') = 'active'),
    'invitations',
      (select count(*) from organization_invitations i where i.organization_id = p_org),
    'sample_loaded',
      exists (select 1 from metrics m where m.organization_id = p_org and m.tags @> array['sample'])
      or exists (select 1 from dmaic_projects p where p.organization_id = p_org and p.project_data->>'sample' = 'true')
  );
end;
$$;

revoke all on function public.ss_onboarding_status(uuid) from public, anon;
grant execute on function public.ss_onboarding_status(uuid) to authenticated;

create or replace function public.ss_load_sample_data(p_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source uuid;
  v_metric uuid;
  v_days int := 30;
  m record;
begin
  perform ss_require_org_member(p_org, true);

  if exists (select 1 from metrics where organization_id = p_org and tags @> array['sample']) then
    raise exception 'Sample data is already loaded' using errcode = 'P0001';
  end if;

  insert into data_sources (organization_id, name, type, status, connection_config, config, records_count, record_count, created_at, updated_at)
  values (
    p_org, 'Sample: Emergency department operations', 'sample', 'active',
    jsonb_build_object('columns', jsonb_build_array('Date', 'Avg Wait Time (min)', 'No-Show Rate (%)', 'Staff Utilization (%)', '30-Day Readmission Rate (%)', 'Avg Length of Stay (hrs)')),
    jsonb_build_object('sample', true),
    v_days * 5, v_days * 5, now(), now()
  )
  returning id into v_source;

  -- name, unit, target, lower, upper, start value, end value, noise, category, type
  for m in
    select * from (values
      ('Average ED Wait Time', 'min', 30::numeric, 0::numeric, 45::numeric, 52::numeric, 38::numeric, 4::numeric, 'Patient Flow', 'operational'),
      ('Patient No-Show Rate', '%', 8, 0, 12, 13.5, 10.5, 1.2, 'Access', 'operational'),
      ('Staff Utilization', '%', 85, 70, 95, 78, 83, 2.5, 'Workforce', 'operational'),
      ('30-Day Readmission Rate', '%', 12, 0, 15, 15.8, 13.9, 0.9, 'Clinical - Readmissions', 'clinical'),
      ('Average Length of Stay', 'hrs', 4, 0, 6, 5.6, 4.9, 0.35, 'Patient Flow', 'operational')
    ) as t(name, unit, target, lo, hi, v0, v1, noise, category, mtype)
  loop
    insert into metrics (organization_id, name, description, unit, target_value, lower_threshold, upper_threshold,
                         baseline_value, current_value, actual_value, data_source_id, category, metric_type,
                         aggregation, time_grain, tags, is_auto_aggregated)
    values (p_org, m.name, 'Sample metric with 30 days of made-up history. Remove it any time from the dashboard.',
            m.unit, m.target, m.lo, m.hi, m.v0, m.v1, m.v1, v_source, m.category, m.mtype,
            'avg', 'daily', array['sample'], false)
    returning id into v_metric;

    -- A gentle improving trend with a weekly rhythm and some noise.
    insert into metric_data (metric_id, organization_id, value, timestamp, source, aggregation_level, quality_score)
    select v_metric, p_org,
           round((m.v0 + (m.v1 - m.v0) * (d::numeric / (v_days - 1))
                  + m.noise * 0.6 * sin(d * 0.9)
                  + m.noise * (random() - 0.5))::numeric, 2),
           date_trunc('day', now()) - make_interval(days => v_days - 1 - d) + interval '12 hours',
           'sample', 'daily', 98
    from generate_series(0, v_days - 1) as d;

    update metrics set current_value = sub.value, actual_value = sub.value
    from (select value from metric_data where metric_id = v_metric order by timestamp desc limit 1) sub
    where id = v_metric;
  end loop;

  insert into dmaic_projects (organization_id, name, description, phase, status, created_by, owner_id, project_data, define_data, expected_savings)
  values (
    p_org,
    'Sample: Reduce emergency department wait times',
    'A worked example of a DMAIC project. Explore it, edit it, or remove it with the rest of the sample data.',
    'measure', 'active', auth.uid(),
    (select id from user_profiles where id = auth.uid()),
    jsonb_build_object('sample', true),
    jsonb_build_object(
      'problemStatement', 'Patients in the emergency department wait an average of 52 minutes to be seen, well above our 30-minute goal. Long waits are worst between 4pm and 10pm and drive patients to leave without being seen.',
      'projectGoal', 'Cut average ED wait time from 52 to 30 minutes within 12 weeks without adding headcount.',
      'businessImpact', 'Each patient who leaves without being seen costs about $1,200 in lost revenue. Reaching the goal is worth roughly $420,000 a year and improves patient satisfaction scores.',
      'targetMetric', 'Average ED Wait Time',
      'currentValue', '52 min',
      'targetValue', '30 min',
      'inScope', jsonb_build_array('Triage process', 'Bed assignment', 'Evening shift staffing pattern'),
      'outOfScope', jsonb_build_array('Building changes', 'New hires'),
      'stakeholders', jsonb_build_array('ED Medical Director', 'Charge Nurses', 'Patient Access', 'Quality Team'),
      'customers', jsonb_build_array('ED patients and families', 'Admitting physicians'),
      'painPoints', jsonb_build_array('Triage backs up at shift change', 'Beds sit empty waiting for cleaning', 'No live view of the waiting room'),
      'documents', jsonb_build_array()
    ),
    420000
  );

  return jsonb_build_object('loaded', true);
end;
$$;

revoke all on function public.ss_load_sample_data(uuid) from public, anon;
grant execute on function public.ss_load_sample_data(uuid) to authenticated;

create or replace function public.ss_remove_sample_data(p_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_metrics int;
  v_projects int;
begin
  perform ss_require_org_member(p_org, true);

  -- Keep anything people built on top of the samples; just unlink it.
  update action_items set related_metric_id = null
    where related_metric_id in (select id from metrics where organization_id = p_org and tags @> array['sample']);
  update hypothesis_tests set metric_id = null
    where metric_id in (select id from metrics where organization_id = p_org and tags @> array['sample']);
  update data_quality_checks set metric_id = null
    where metric_id in (select id from metrics where organization_id = p_org and tags @> array['sample']);
  update action_items set related_project_id = null
    where related_project_id in (select id from dmaic_projects where organization_id = p_org and project_data->>'sample' = 'true');
  update pm_projects set dmaic_project_id = null
    where dmaic_project_id in (select id from dmaic_projects where organization_id = p_org and project_data->>'sample' = 'true');

  delete from metrics where organization_id = p_org and tags @> array['sample'];
  get diagnostics v_metrics = row_count;
  delete from dmaic_projects where organization_id = p_org and project_data->>'sample' = 'true';
  get diagnostics v_projects = row_count;
  delete from data_sources where organization_id = p_org and config->>'sample' = 'true';

  return jsonb_build_object('metrics', v_metrics, 'projects', v_projects);
end;
$$;

revoke all on function public.ss_remove_sample_data(uuid) from public, anon;
grant execute on function public.ss_remove_sample_data(uuid) to authenticated;
