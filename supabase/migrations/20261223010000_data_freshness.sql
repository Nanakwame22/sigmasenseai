-- Data freshness: when did each metric last get a reading, how often does it
-- normally get one, and is it overdue?
--
-- A metric's cadence is the median gap between its last 20 readings. It is
-- stale once its newest reading is older than three cadences (at least an
-- hour). Metrics with fewer than three readings have no cadence and use a
-- 7-day allowance. CPI-bridge metrics are derived on page visits, so their
-- timestamps say nothing about the source; they are left out.

-- "Latest readings for a metric" is the most common query on this table.
create index if not exists idx_metric_data_metric_ts on public.metric_data (metric_id, "timestamp" desc);

create or replace function public.ss_metric_freshness_internal(p_org uuid default null)
returns table (
  organization_id uuid,
  metric_id uuid,
  name text,
  is_sample boolean,
  last_at timestamptz,
  cadence_seconds numeric,
  stale_after_seconds numeric,
  is_stale boolean,
  became_stale_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with recent as (
    select m.organization_id, m.id as metric_id, m.name,
           coalesce(m.tags @> array['sample'], false) as is_sample,
           r.ts
    from metrics m
    cross join lateral (
      select d."timestamp" as ts
      from metric_data d
      where d.metric_id = m.id
      order by d."timestamp" desc
      limit 20
    ) r
    where (p_org is null or m.organization_id = p_org)
      and not coalesce(m.tags @> array['cpi-bridge'], false)
  ),
  gaps as (
    select metric_id, extract(epoch from ts - lead(ts) over (partition by metric_id order by ts desc)) as gap
    from recent
  ),
  cadence as (
    select metric_id, percentile_cont(0.5) within group (order by gap) as cadence, count(*) as n
    from gaps
    where gap > 0
    group by metric_id
  ),
  summary as (
    select r.organization_id, r.metric_id, r.name, r.is_sample, max(r.ts) as last_at
    from recent r
    group by r.organization_id, r.metric_id, r.name, r.is_sample
  )
  select s.organization_id, s.metric_id, s.name, s.is_sample, s.last_at,
         round(c.cadence::numeric) as cadence_seconds,
         round(case when c.n >= 2 then greatest(3 * c.cadence, 3600) else 7 * 86400 end::numeric) as stale_after_seconds,
         now() > s.last_at + make_interval(secs => case when c.n >= 2 then greatest(3 * c.cadence, 3600) else 7 * 86400 end) as is_stale,
         s.last_at + make_interval(secs => case when c.n >= 2 then greatest(3 * c.cadence, 3600) else 7 * 86400 end) as became_stale_at
  from summary s
  left join cadence c on c.metric_id = s.metric_id;
$$;

revoke all on function public.ss_metric_freshness_internal(uuid) from public, anon, authenticated;
grant execute on function public.ss_metric_freshness_internal(uuid) to service_role;

-- What the app shows: a workspace summary (real data only; sample metrics
-- don't count, so a demo can't make old real data look current) plus a
-- per-metric list for badges.
create or replace function public.ss_data_freshness(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform ss_require_org_member(p_org);

  select jsonb_build_object(
    'checked_at', now(),
    'metrics_with_data', count(*) filter (where not f.is_sample),
    'stale_count', count(*) filter (where not f.is_sample and f.is_stale),
    'newest_at', max(f.last_at) filter (where not f.is_sample),
    'stale_examples', coalesce((
      select jsonb_agg(x order by x->>'last_at' desc)
      from (
        select jsonb_build_object('name', g.name, 'last_at', g.last_at) as x
        from ss_metric_freshness_internal(p_org) g
        where g.is_stale and not g.is_sample
        order by g.last_at desc
        limit 3
      ) t
    ), '[]'::jsonb),
    'metrics', coalesce(jsonb_object_agg(f.metric_id, jsonb_build_object(
      'last_at', f.last_at,
      'cadence_seconds', f.cadence_seconds,
      'is_stale', f.is_stale
    )), '{}'::jsonb)
  )
  into v
  from ss_metric_freshness_internal(p_org) f;

  return v;
end;
$$;

revoke all on function public.ss_data_freshness(uuid) from public, anon;
grant execute on function public.ss_data_freshness(uuid) to authenticated;
