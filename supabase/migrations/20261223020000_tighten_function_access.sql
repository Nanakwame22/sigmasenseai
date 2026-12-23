-- Tighten who can call database functions over the API (Supabase security
-- advisor findings). Postgres grants EXECUTE to PUBLIC by default, which
-- includes signed-out (anon) callers.

-- 1. feed_model_learning ran as owner with no checks: anyone, even signed
--    out, could shift any organization's model accuracy. Now: signed-in
--    members only, their own organizations only, and a bounded change
--    (the app sends at most ±0.22).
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
  set accuracy        = greatest(60.0, least(99.9, accuracy + greatest(-0.25, least(0.25, coalesce(p_accuracy_delta, 0))))),
      learn_count     = learn_count + 1,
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

-- 2. PHI encryption helpers are only used by the phi-data-handler edge
--    function with the service role. Nobody else needs them.
alter function public.encrypt_phi_value(text, text) set search_path = public, extensions, pg_temp;
alter function public.decrypt_phi_value(text, text) set search_path = public, extensions, pg_temp;
revoke all on function public.encrypt_phi_value(text, text) from public, anon, authenticated;
revoke all on function public.decrypt_phi_value(text, text) from public, anon, authenticated;
grant execute on function public.encrypt_phi_value(text, text) to service_role;
grant execute on function public.decrypt_phi_value(text, text) to service_role;

-- 3. Permission checks used by row-level security. All 45 policies that use
--    them apply to signed-in users only, so signed-out callers don't need them.
revoke all on function public.ss_can_bootstrap_org_membership(uuid, uuid) from public, anon;
revoke all on function public.ss_can_manage_integrations(uuid) from public, anon;
revoke all on function public.ss_can_manage_team(uuid) from public, anon;
revoke all on function public.ss_can_view_audit_logs(uuid) from public, anon;
revoke all on function public.ss_get_org_membership(uuid) from public, anon;
revoke all on function public.ss_is_org_member(uuid) from public, anon;
grant execute on function public.ss_can_bootstrap_org_membership(uuid, uuid) to authenticated, service_role;
grant execute on function public.ss_can_manage_integrations(uuid) to authenticated, service_role;
grant execute on function public.ss_can_manage_team(uuid) to authenticated, service_role;
grant execute on function public.ss_can_view_audit_logs(uuid) to authenticated, service_role;
grant execute on function public.ss_get_org_membership(uuid) to authenticated, service_role;
grant execute on function public.ss_is_org_member(uuid) to authenticated, service_role;

-- 4. Trigger functions. EXECUTE is checked when a trigger is created, not
--    when it fires, so nobody needs to call these over the API.
revoke all on function public.ss_dq_result_fill_org() from public, anon, authenticated;
revoke all on function public.ss_fill_org_from_caller() from public, anon, authenticated;
revoke all on function public.ss_seed_cpi_workflow_settings() from public, anon, authenticated;
revoke all on function public.ss_set_updated_at() from public, anon, authenticated;
revoke all on function public.ss_prevent_security_log_mutation() from public, anon, authenticated;

-- 5. Pin search_path on the remaining helpers so a caller's session can't
--    redirect the names they use.
alter function public.ss_normalize_role(text) set search_path = public, pg_temp;
alter function public.ss_prevent_security_log_mutation() set search_path = public, pg_temp;
alter function public.ss_auth_email() set search_path = public, pg_temp;
alter function public.ss_set_updated_at() set search_path = public, pg_temp;
alter function public.ss_plan_limits(text) set search_path = public, pg_temp;
alter function public.ss_raise_plan(text) set search_path = public, pg_temp;
