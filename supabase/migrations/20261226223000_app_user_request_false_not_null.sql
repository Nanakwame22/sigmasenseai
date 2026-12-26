-- ss_is_app_user_request() returned NULL, not false, when a session carries no
-- JWT claims (SQL run by an operator, pg_cron jobs). Guards written as
-- "if not ss_is_app_user_request() then return new" therefore did not return
-- for those sessions and applied member-only rules to them: the new settings
-- guard tried to write an audit row with no user and failed, and the plan,
-- invitation and role guards could refuse server-side maintenance. App and
-- edge-function requests always carry a role, so members were not affected.
--
-- Return false when there are no claims. Guards of the form
-- "if ss_is_app_user_request() then" behave exactly as before.
create or replace function public.ss_is_app_user_request()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    coalesce(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
      nullif(current_setting('request.jwt.claim.role', true), '')
    ) in ('authenticated', 'anon'),
    false
  );
$$;
