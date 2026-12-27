-- uploaded_files had 17 overlapping policies. Thirteen of them only checked
-- auth.uid() = user_id, so a member blocked by their workspace's security
-- settings (IP allow-list, two-factor, password expiry) could still read and
-- change the files they had uploaded themselves.
--
-- Replace them with one policy per command. Every one goes through
-- ss_is_org_member, which applies the workspace security checks. Writes stay
-- limited to the person who uploaded the file, as before.

do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'uploaded_files' loop
    execute format('drop policy %I on public.uploaded_files', p.policyname);
  end loop;
end $$;

alter table public.uploaded_files enable row level security;

create policy "uploaded_files: members read their org files"
  on public.uploaded_files for select to authenticated
  using (public.ss_is_org_member(organization_id));

create policy "uploaded_files: members add their own files"
  on public.uploaded_files for insert to authenticated
  with check (user_id = (select auth.uid()) and public.ss_is_org_member(organization_id));

create policy "uploaded_files: uploaders update their files"
  on public.uploaded_files for update to authenticated
  using (user_id = (select auth.uid()) and public.ss_is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and public.ss_is_org_member(organization_id));

create policy "uploaded_files: uploaders delete their files"
  on public.uploaded_files for delete to authenticated
  using (user_id = (select auth.uid()) and public.ss_is_org_member(organization_id));
