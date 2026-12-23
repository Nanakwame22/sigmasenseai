-- Automatic data feed: API keys that can send readings.
--
-- api_keys stored the full key in plain text (readable by any member) and
-- nothing checked keys. Now keys are created on the server, only a SHA-256
-- hash and the last four characters are stored, and the full key is shown
-- once. ss_ingest_readings checks a key and imports readings with the same
-- logic as the CSV upload (ss_import_readings).

alter table public.api_keys alter column key_value drop not null;
alter table public.api_keys add column if not exists key_hash text;
alter table public.api_keys add column if not exists key_hint text;
create unique index if not exists api_keys_key_hash_key on public.api_keys (key_hash) where key_hash is not null;

-- People who can manage integrations create keys. Returns the key once.
create or replace function public.ss_create_api_key(
  p_org uuid,
  p_name text,
  p_permissions text[] default array['write:metrics'],
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text;
  v_id uuid;
begin
  -- Same rule as adding rows to api_keys directly.
  if auth.uid() is null or not ss_can_manage_integrations(p_org) then
    raise exception 'Only people who manage integrations can create API keys' using errcode = '42501';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'Give the key a name' using errcode = '22023';
  end if;
  v_key := 'ssk_' || encode(gen_random_bytes(24), 'hex');
  insert into api_keys (organization_id, name, key_value, key_hash, key_hint, permissions, status, is_active, expires_at, created_by)
  values (p_org, btrim(p_name), null, encode(digest(v_key, 'sha256'), 'hex'), right(v_key, 4),
          to_jsonb(coalesce(p_permissions, array['write:metrics'])), 'active', true, p_expires_at, auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'api_key', v_key, 'key_hint', right(v_key, 4));
end;
$$;
revoke all on function public.ss_create_api_key(uuid, text, text[], timestamptz) from public, anon;
grant execute on function public.ss_create_api_key(uuid, text, text[], timestamptz) to authenticated;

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
  -- Called by a signed-in user: must belong to the workspace (and row-level
  -- security applies). Called from ss_ingest_readings, which runs as the
  -- function owner after checking an API key for this workspace.
  if current_user not in ('postgres', 'supabase_admin', 'service_role') then
    if auth.uid() is null then
      raise exception 'Sign in required' using errcode = '42501';
    end if;
    perform ss_require_org_member(p_org);
  end if;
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

-- Used by the ingest-readings edge function (service role only).
create or replace function public.ss_ingest_readings(p_key text, p_rows jsonb, p_dry_run boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key api_keys%rowtype;
  v_result jsonb;
begin
  select * into v_key from api_keys
  where key_hash = encode(digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then
    raise exception 'Invalid API key' using errcode = '28000';
  end if;
  if v_key.status <> 'active' or v_key.is_active is false then
    raise exception 'This API key is paused' using errcode = '28000';
  end if;
  if v_key.expires_at is not null and v_key.expires_at < now() then
    raise exception 'This API key has expired' using errcode = '28000';
  end if;
  if not (coalesce(v_key.permissions, '[]'::jsonb) ? 'write:metrics') then
    raise exception 'This API key cannot write readings (needs write:metrics)' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Send a non-empty list of readings' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Send at most 5,000 readings per request' using errcode = '22023';
  end if;

  v_result := ss_import_readings(v_key.organization_id, p_rows, 'api:' || v_key.name, p_dry_run);
  if not p_dry_run then
    update api_keys set last_used_at = now() where id = v_key.id;
  end if;
  return v_result;
end;
$$;
revoke all on function public.ss_ingest_readings(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.ss_ingest_readings(text, jsonb, boolean) to service_role;
