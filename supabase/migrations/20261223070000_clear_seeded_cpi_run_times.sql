-- Seeded "last run" times on the built-in CPI entries were not real runs.
-- Real times now come from cpi_workflow_settings / cpi_domain_snapshots and
-- from manual "Run Check Now".
update public.cpi_models set last_run_at = null
where model_key in ('ed-surge', 'lab-escalation', 'readmission', 'bed-forecast', 'staffing-demand');
