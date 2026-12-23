-- Storage: keep each organization's files private to that organization.
--
-- Before: the "uploads" bucket was public (anyone with a link could download
-- a file) and its policies let ANY signed-in user read, upload or delete ANY
-- object, across organizations. The app uploads to "data-files", which did not
-- exist, so those uploads failed silently and file quality checks could not
-- run.
--
-- After:
--   uploads     private; paths are data-integration/<org_id>/<file>; members
--               of <org_id> can read/upload/delete under it, nobody else.
--   data-files  new, private, 50 MB limit; paths are <org_id>/<file>; same rule.

-- Membership test on a path segment. Text comparison, so a malformed folder
-- name simply fails the check instead of raising a cast error.
create or replace function public.ss_is_member_of_org_text(p_org text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.user_organizations uo
    where uo.organization_id::text = p_org
      and uo.user_id = auth.uid()
      and coalesce(uo.status, 'active') = 'active'
  );
$$;
revoke all on function public.ss_is_member_of_org_text(text) from public, anon;
grant execute on function public.ss_is_member_of_org_text(text) to authenticated, service_role;

-- uploads: private + org-scoped
update storage.buckets set public = false where id = 'uploads';

drop policy if exists "Allow authenticated reads" on storage.objects;
drop policy if exists "Allow authenticated uploads" on storage.objects;
drop policy if exists "Allow authenticated deletes" on storage.objects;

create policy "uploads: members read their org files" on storage.objects
  for select to authenticated
  using (bucket_id = 'uploads' and public.ss_is_member_of_org_text((storage.foldername(name))[2]));
create policy "uploads: members add files to their org" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and public.ss_is_member_of_org_text((storage.foldername(name))[2]));
create policy "uploads: members delete their org files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'uploads' and public.ss_is_member_of_org_text((storage.foldername(name))[2]));

-- data-files: new private bucket, org-scoped
insert into storage.buckets (id, name, public, file_size_limit)
values ('data-files', 'data-files', false, 52428800)
on conflict (id) do update set public = false;

create policy "data-files: members read their org files" on storage.objects
  for select to authenticated
  using (bucket_id = 'data-files' and public.ss_is_member_of_org_text((storage.foldername(name))[1]));
create policy "data-files: members add files to their org" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'data-files' and public.ss_is_member_of_org_text((storage.foldername(name))[1]));
create policy "data-files: members update their org files" on storage.objects
  for update to authenticated
  using (bucket_id = 'data-files' and public.ss_is_member_of_org_text((storage.foldername(name))[1]))
  with check (bucket_id = 'data-files' and public.ss_is_member_of_org_text((storage.foldername(name))[1]));
create policy "data-files: members delete their org files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'data-files' and public.ss_is_member_of_org_text((storage.foldername(name))[1]));
