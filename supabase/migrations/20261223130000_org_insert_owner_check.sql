-- Any signed-in user may create an organization (onboarding needs it), but
-- the row must name them as its creator. created_by already defaults to
-- auth.uid(), so the app's inserts pass unchanged; a client can no longer
-- create an organization attributed to someone else.
drop policy if exists "Users can insert organizations" on public.organizations;
create policy "Users can insert organizations"
  on public.organizations
  for insert
  to authenticated
  with check (created_by = (select auth.uid()));
