-- The CPI tables had "allow all" policies: anyone with the public anon key
-- (no sign-in) could read, insert, update and delete cpi_domain_snapshots and
-- cpi_feed, which every customer sees in the CPI Command Center.
-- cpi_decision_cases let any signed-in user delete rows.
--
-- CPI is only used inside the signed-in dashboard, and edge functions write
-- with the service role (unaffected by RLS). New access:
--   anon          -> nothing
--   authenticated -> select, insert, update (what the app does today)
--   delete        -> service role only
--
-- These tables still have no organization_id, so signed-in users of different
-- organizations share them; per-organization scoping is a separate change.

-- cpi_domain_snapshots
drop policy if exists "Allow public all cpi_domain_snapshots" on public.cpi_domain_snapshots;
drop policy if exists "Public read cpi_domain_snapshots" on public.cpi_domain_snapshots;
drop policy if exists "Authenticated update cpi_domain_snapshots" on public.cpi_domain_snapshots;
create policy "cpi_domain_snapshots_auth_select" on public.cpi_domain_snapshots for select to authenticated using (true);
create policy "cpi_domain_snapshots_auth_insert" on public.cpi_domain_snapshots for insert to authenticated with check (true);
create policy "cpi_domain_snapshots_auth_update" on public.cpi_domain_snapshots for update to authenticated using (true) with check (true);

-- cpi_feed
drop policy if exists "Allow public insert cpi_feed" on public.cpi_feed;
drop policy if exists "Allow public read cpi_feed" on public.cpi_feed;
drop policy if exists "Public read cpi_feed" on public.cpi_feed;
drop policy if exists "Allow public update cpi_feed" on public.cpi_feed;
drop policy if exists "Authenticated update cpi_feed" on public.cpi_feed;
create policy "cpi_feed_auth_select" on public.cpi_feed for select to authenticated using (true);
create policy "cpi_feed_auth_insert" on public.cpi_feed for insert to authenticated with check (true);
create policy "cpi_feed_auth_update" on public.cpi_feed for update to authenticated using (true) with check (true);

-- cpi_decision_cases: replace FOR ALL (incl. delete) with select/insert/update
drop policy if exists "authenticated_all" on public.cpi_decision_cases;
create policy "cpi_decision_cases_auth_select" on public.cpi_decision_cases for select to authenticated using (true);
create policy "cpi_decision_cases_auth_insert" on public.cpi_decision_cases for insert to authenticated with check (true);
create policy "cpi_decision_cases_auth_update" on public.cpi_decision_cases for update to authenticated using (true) with check (true);

-- Belt and braces: no table privileges for anon on any CPI table.
revoke all on public.cpi_domain_snapshots, public.cpi_feed, public.cpi_decision_cases, public.cpi_models from anon;
