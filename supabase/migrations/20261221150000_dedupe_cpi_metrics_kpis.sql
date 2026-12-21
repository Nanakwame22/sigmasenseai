-- Clean up duplicates created by the CPI metrics bridge (fixed in 2cdd5cc)
-- and make them impossible from now on.
--
-- Before: 134 metrics (68 duplicate CPI copies), 1,199 KPIs (6 real per org).
-- Keeper rule: the OLDEST copy, which the fixed bridge now always writes to.
-- No history is lost: every row referencing a duplicate is moved to its keeper
-- BEFORE the duplicate is deleted (metric_data and kpis cascade on delete).

-- 1. Stable key for CPI metrics: the value of the "cpi-key:<key>" tag.
create or replace function public.ss_cpi_metric_key(tags text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select substring(t from 9) from unnest(tags) as t where t like 'cpi-key:%' limit 1
$$;

-- 2. Map each duplicate CPI metric to its keeper (oldest per org + key).
create temp table _cpi_metric_map as
select id as dup_id, keeper_id
from (
  select
    id,
    row_number()  over w as rn,
    first_value(id) over w as keeper_id
  from public.metrics
  where public.ss_cpi_metric_key(tags) is not null
  window w as (partition by organization_id, public.ss_cpi_metric_key(tags) order by created_at, id)
) ranked
where rn > 1;

-- 3. Move every reference from duplicates to keepers.
update public.metric_data           t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.kpis                  t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.alerts                t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.forecasts             t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.anomalies             t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.root_cause_analyses   t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.simulations           t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.kpi_scorecard_metrics t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.hypothesis_tests      t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.data_quality_checks   t set metric_id         = m.keeper_id from _cpi_metric_map m where t.metric_id         = m.dup_id;
update public.action_items          t set related_metric_id = m.keeper_id from _cpi_metric_map m where t.related_metric_id = m.dup_id;
update public.what_if_scenarios     t set base_metric_id    = m.keeper_id from _cpi_metric_map m where t.base_metric_id    = m.dup_id;
update public.kpi_aggregation_jobs  t set target_metric_id  = m.keeper_id from _cpi_metric_map m where t.target_metric_id  = m.dup_id;

-- 4. Delete the now-unreferenced duplicate metrics.
delete from public.metrics where id in (select dup_id from _cpi_metric_map);

-- 5. Collapse duplicate KPIs (same org + metric + name): keep the oldest row,
--    carrying over the most recently refreshed value and status.
create temp table _kpi_map as
select id as dup_id, keeper_id
from (
  select id,
         row_number()  over w as rn,
         first_value(id) over w as keeper_id
  from public.kpis
  window w as (partition by organization_id, metric_id, name order by created_at, id)
) ranked
where rn > 1;

update public.kpis k
set last_value   = latest.last_value,
    status       = latest.status,
    last_updated = latest.last_updated
from (
  select distinct on (organization_id, metric_id, name)
         organization_id, metric_id, name, last_value, status, last_updated
  from public.kpis
  order by organization_id, metric_id, name, last_updated desc nulls last
) latest
where k.id in (select keeper_id from _kpi_map)
  and k.organization_id = latest.organization_id
  and k.metric_id is not distinct from latest.metric_id
  and k.name = latest.name;

update public.scorecard_kpis t set kpi_id = m.keeper_id from _kpi_map m where t.kpi_id = m.dup_id;

delete from public.kpis where id in (select dup_id from _kpi_map);

drop table _kpi_map;
drop table _cpi_metric_map;

-- 6. Guardrails: duplicates become impossible, even across browser tabs.
create unique index if not exists metrics_org_cpi_key_unique
  on public.metrics (organization_id, public.ss_cpi_metric_key(tags))
  where public.ss_cpi_metric_key(tags) is not null;

create unique index if not exists kpis_org_metric_name_unique
  on public.kpis (organization_id, metric_id, name);
