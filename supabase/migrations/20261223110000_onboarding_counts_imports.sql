-- "Connect your data" on the getting-started checklist only counted data
-- sources and uploaded files, so an organization that imported readings
-- from a CSV or sent them through the API still saw it as "to do".
-- Imported and API readings now count as connected data too.
create or replace function public.ss_onboarding_status(p_org uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
begin
  perform ss_require_org_member(p_org);
  return jsonb_build_object(
    'data_sources',
      (select count(*) from data_sources d
        where d.organization_id = p_org and coalesce(d.config->>'sample', '') <> 'true')
      + (select count(*) from uploaded_files u where u.organization_id = p_org)
      + (case when exists (
          select 1 from metric_data md
          where md.organization_id = p_org
            and (md.source like 'csv-import%' or md.source like 'api:%' or md.source like 'etl:%')
        ) then 1 else 0 end),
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
$function$;
