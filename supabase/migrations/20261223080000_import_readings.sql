-- Import time-stamped readings in one transaction.
--
-- p_rows: [{ "metric": "ED Wait Time", "timestamp": "2026-12-01T08:00:00Z",
--            "value": 42.5, "unit": "min" }, ...]
-- Readings attach to the organization's existing metric with the same name
-- (ignoring case and surrounding spaces); unknown names become new metrics.
-- A reading that already exists for the same metric and time is skipped, and
-- repeats inside the file keep the last one, so re-uploading a file is safe.
-- Each touched metric's current value becomes its newest reading. Readings
-- dated more than an hour ahead are left out and counted (readings_future).
-- With p_dry_run = true nothing is written; the same summary is returned so
-- the app can show a preview.
--
-- Runs as the caller (security invoker), so the usual row-level security,
-- roles and the read-only guard for lapsed subscriptions all apply.
create or replace function public.ss_import_readings(
  p_org uuid,
  p_rows jsonb,
  p_source text default 'csv-import',
  p_dry_run boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
  v_added int := 0;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  perform ss_require_org_member(p_org);
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Rows must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 20000 then
    raise exception 'Send at most 20,000 readings at a time' using errcode = '22023';
  end if;

  -- Scratch tables from an earlier call in the same transaction.
  drop table if exists pg_temp._in, pg_temp._map, pg_temp._new_rows;

  create temp table _in on commit drop as
  select distinct on (lower(btrim(r->>'metric')), (r->>'timestamp')::timestamptz)
    btrim(r->>'metric') as metric,
    lower(btrim(r->>'metric')) as key,
    (r->>'timestamp')::timestamptz as ts,
    (r->>'value')::numeric as val,
    nullif(btrim(r->>'unit'), '') as unit
  from jsonb_array_elements(p_rows) with ordinality as e(r, n)
  where nullif(btrim(r->>'metric'), '') is not null
    and nullif(r->>'value', '') is not null
    and nullif(r->>'timestamp', '') is not null
    -- A reading from the future (wrong clock or time zone) would make the
    -- data look fresh when it is not; leave it out and report it.
    and (r->>'timestamp')::timestamptz <= now() + interval '1 hour'
  order by lower(btrim(r->>'metric')), (r->>'timestamp')::timestamptz, n desc;

  -- Existing metric for each name (oldest wins if names repeat).
  create temp table _map on commit drop as
  select s.key, s.metric, s.unit, s.metric_id, s.metric_id is null as was_new
  from (
    select k.key, k.metric, k.unit,
           (select m.id from metrics m
            where m.organization_id = p_org and lower(btrim(m.name)) = k.key
            order by m.created_at limit 1) as metric_id
    from (select key, min(metric) as metric, max(unit) as unit from _in group by key) k
  ) s;

  create temp table _new_rows on commit drop as
  select i.key, i.ts, i.val
  from _in i
  join _map mp on mp.key = i.key
  where mp.metric_id is null
     or not exists (
       select 1 from metric_data d
       where d.metric_id = mp.metric_id and d."timestamp" = i.ts
     );

  if not p_dry_run then
    with ins as (
      insert into metrics (organization_id, name, unit, description, current_value, tags)
      select p_org, mp.metric, mp.unit, 'Created by import', null, array['imported']
      from _map mp
      where mp.metric_id is null
      returning id, lower(btrim(name)) as key
    )
    update _map mp set metric_id = ins.id from ins where ins.key = mp.key;

    insert into metric_data (metric_id, organization_id, value, "timestamp", source, aggregation_level)
    select mp.metric_id, p_org, nr.val, nr.ts, p_source, 'raw'
    from _new_rows nr
    join _map mp on mp.key = nr.key;
    get diagnostics v_added = row_count;

    update metrics m
    set current_value = latest.value
    from (
      select distinct on (d.metric_id) d.metric_id, d.value
      from metric_data d
      where d.metric_id in (select metric_id from _map)
      order by d.metric_id, d."timestamp" desc
    ) latest
    where m.id = latest.metric_id;
  end if;

  select jsonb_build_object(
    'dry_run', p_dry_run,
    'rows_received', jsonb_array_length(p_rows),
    'readings_in_file', (select count(*) from _in),
    'readings_future', (select count(*) from jsonb_array_elements(p_rows) r
                        where nullif(r->>'timestamp', '') is not null
                          and (r->>'timestamp')::timestamptz > now() + interval '1 hour'),
    'readings_added', case when p_dry_run then (select count(*) from _new_rows) else v_added end,
    'readings_skipped', (select count(*) from _in) - (select count(*) from _new_rows),
    'metrics_matched', (select count(*) from _map where not was_new),
    'metrics_created', (select count(*) from _map where was_new),
    'first_at', (select min(ts) from _in),
    'last_at', (select max(ts) from _in),
    'metrics', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', mp.metric,
        'is_new', mp.was_new,
        'in_file', (select count(*) from _in i where i.key = mp.key),
        'new_readings', (select count(*) from _new_rows nr where nr.key = mp.key),
        'last_at', (select max(ts) from _in i where i.key = mp.key)
      ) order by mp.metric)
      from _map mp), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.ss_import_readings(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.ss_import_readings(uuid, jsonb, text, boolean) to authenticated;
