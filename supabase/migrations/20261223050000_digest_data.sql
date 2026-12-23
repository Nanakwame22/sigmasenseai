-- Everything the daily / weekly summary email needs for one organization,
-- covering the last p_days days. Used by the scheduler (sending) and the
-- digest-preview function (showing it in the app), so both always match.
-- Service role only: callers check membership first.

create or replace function public.ss_digest_data(p_org uuid, p_days int)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 31)));
  v_prev  timestamptz := v_since - make_interval(days => greatest(1, least(p_days, 31)));
  v jsonb;
begin
  select jsonb_build_object(
    'organization', (select jsonb_build_object('id', o.id, 'name', o.name, 'timezone', coalesce(o.timezone, 'UTC'))
                     from organizations o where o.id = p_org),
    'period_days', p_days,
    'since', v_since,
    'generated_at', now(),

    'alerts', jsonb_build_object(
      'new_count', (select count(*) from alerts a where a.organization_id = p_org and a.created_at >= v_since),
      'by_severity', coalesce((select jsonb_object_agg(sev, n) from (
          select coalesce(a.severity, 'unknown') sev, count(*) n from alerts a
          where a.organization_id = p_org and a.created_at >= v_since group by 1) s), '{}'::jsonb),
      'open_count', (select count(*) from alerts a where a.organization_id = p_org and a.status in ('new', 'acknowledged')),
      -- Grouped by title so a repeating alert shows once, with how many.
      'top_open', coalesce((select jsonb_agg(x) from (
          select jsonb_build_object('title', a.title, 'severity', a.severity, 'count', count(*), 'latest_at', max(a.created_at)) x
          from alerts a where a.organization_id = p_org and a.status in ('new', 'acknowledged')
          group by a.title, a.severity
          order by case a.severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, max(a.created_at) desc
          limit 5) t), '[]'::jsonb)
    ),

    'freshness', (select jsonb_build_object(
        'metrics_with_data', count(*),
        'stale_count', count(*) filter (where f.is_stale),
        'newest_at', max(f.last_at))
      from ss_metric_freshness_internal(p_org) f where not f.is_sample),

    'integrations', jsonb_build_object(
      'set_up', (select count(*) from cpi_integration_configs c where c.organization_id = p_org),
      'receiving', (select count(*) from cpi_integration_configs c
                    where c.organization_id = p_org and c.last_received_at > now() - interval '24 hours'),
      'waiting', coalesce((select jsonb_agg(c.integration_id order by c.integration_id) from cpi_integration_configs c
                           where c.organization_id = p_org
                             and (c.last_received_at is null or c.last_received_at <= now() - interval '24 hours')), '[]'::jsonb)
    ),

    'projects', jsonb_build_object(
      'active', (select count(*) from dmaic_projects p where p.organization_id = p_org and p.status = 'active'
                 and coalesce(p.project_data->>'sample', '') <> 'true'),
      'updated', (select count(*) from dmaic_projects p where p.organization_id = p_org and p.updated_at >= v_since
                  and coalesce(p.project_data->>'sample', '') <> 'true'),
      'completed', (select count(*) from dmaic_projects p where p.organization_id = p_org and p.status = 'completed'
                    and p.updated_at >= v_since and coalesce(p.project_data->>'sample', '') <> 'true')
    ),

    'actions_completed', (select count(*) from action_items ai where ai.organization_id = p_org and ai.completed_at >= v_since),

    -- Biggest changes: average this period vs the period before, for real
    -- (not sample, not derived) metrics with readings in both.
    'movers', coalesce((select jsonb_agg(x order by abs((x->>'change_pct')::numeric) desc) from (
        select jsonb_build_object(
                 'name', m.name, 'unit', m.unit,
                 'current', round(cur.avg_v::numeric, 2), 'previous', round(prev.avg_v::numeric, 2),
                 'change_pct', round(((cur.avg_v - prev.avg_v) / abs(prev.avg_v) * 100)::numeric, 1),
                 'target', m.target_value) x
        from metrics m
        cross join lateral (select avg(d.value) avg_v, count(*) n from metric_data d
                            where d.metric_id = m.id and d."timestamp" >= v_since and d."timestamp" <= now()) cur
        cross join lateral (select avg(d.value) avg_v, count(*) n from metric_data d
                            where d.metric_id = m.id and d."timestamp" >= v_prev and d."timestamp" < v_since) prev
        where m.organization_id = p_org
          and not coalesce(m.tags @> array['sample'], false)
          and not coalesce(m.tags @> array['cpi-bridge'], false)
          and cur.n > 0 and prev.n > 0 and prev.avg_v <> 0
        order by abs((cur.avg_v - prev.avg_v) / abs(prev.avg_v)) desc
        limit 3) t), '[]'::jsonb)
  ) into v;

  return v;
end;
$$;

revoke all on function public.ss_digest_data(uuid, int) from public, anon, authenticated;
grant execute on function public.ss_digest_data(uuid, int) to service_role;
