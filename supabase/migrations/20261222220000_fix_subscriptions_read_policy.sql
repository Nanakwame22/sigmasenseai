-- The old policy compared subscriptions.org_id with itself inside the subquery,
-- so any signed-in user with a membership could read every organization's
-- subscription (including Stripe customer IDs). Limit reads to the caller's
-- own active organizations.
drop policy if exists "Users can read own org subscription" on public.subscriptions;

create policy "Users can read own org subscription"
  on public.subscriptions
  for select
  to authenticated
  using (
    org_id in (
      select uo.organization_id
      from public.user_organizations uo
      where uo.user_id = (select auth.uid())
        and uo.status = 'active'
    )
  );
