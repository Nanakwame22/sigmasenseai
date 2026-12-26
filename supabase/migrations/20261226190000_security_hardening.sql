-- Security hardening, from the review of 26 Dec 2026.
--
-- 1. Only workspace admins change workspace settings. The policy
--    "Enable Update for organization members" let any member, viewers
--    included, edit the organization row (name, settings, alert switches,
--    security options). The admin policy matched only the literal role
--    'admin'; use the normalised role so owners and org leaders count too.
--    Billing columns stay protected by ss_protect_org_billing_columns.
drop policy if exists "Enable Update for organization members" on public.organizations;
drop policy if exists "Users can update their organizations" on public.organizations;
create policy "organizations: admins update" on public.organizations
  for update to authenticated
  using (exists (select 1 from public.ss_get_org_membership(id) m where m.normalized_role = 'admin'))
  with check (exists (select 1 from public.ss_get_org_membership(id) m where m.normalized_role = 'admin'));

-- 2. Joining a workspace with no members ("bootstrap") is only for the
--    person who created it, right after creating it. Before, anyone who knew
--    the id of a workspace whose members had all left could join it as admin.
create or replace function public.ss_can_bootstrap_org_membership(target_org uuid, target_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = target_user
    and exists (select 1 from public.organizations o where o.id = target_org and o.created_by = auth.uid())
    and not exists (select 1 from public.user_organizations uo where uo.organization_id = target_org);
$$;

-- 3. Only active memberships count, as in ss_require_org_member. Today every
--    membership is active, so nothing changes now; it stops a deactivated
--    member keeping access through the 46 policies that use ss_is_org_member
--    and the 22 that use the ss_can_* checks.
create or replace function public.ss_is_org_member(target_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_organizations uo
    where uo.organization_id = target_org and uo.user_id = auth.uid()
      and coalesce(uo.status, 'active') = 'active'
  );
$$;

create or replace function public.ss_get_org_membership(target_org uuid)
returns table(normalized_role text, permissions jsonb) language sql stable security definer set search_path = public as $$
  select public.ss_normalize_role(uo.role::text) as normalized_role,
         coalesce(uo.permissions, '{}'::jsonb) as permissions
  from public.user_organizations uo
  where uo.organization_id = target_org and uo.user_id = auth.uid()
    and coalesce(uo.status, 'active') = 'active'
  order by uo.created_at asc
  limit 1;
$$;

-- 4. Only admins grant or remove admin rights. Managers can manage the team,
--    but could promote themselves (or an invite to another address) to admin,
--    or demote an admin. Nobody but an admin changes their own role or
--    permissions. The creator joining a new workspace, and someone accepting
--    an admin invitation an admin sent, are still allowed.
create or replace function public.ss_guard_role_changes()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ss_is_app_user_request() then return new; end if;
  if exists (select 1 from public.ss_get_org_membership(new.organization_id) m where m.normalized_role = 'admin') then
    return new;
  end if;

  if tg_table_name = 'organization_invitations' then
    if public.ss_normalize_role(new.role) = 'admin' and (tg_op = 'INSERT' or new.role is distinct from old.role) then
      raise exception 'Only admins can invite admins' using errcode = '42501';
    end if;
    return new;
  end if;

  -- user_organizations
  if tg_op = 'INSERT' then
    if public.ss_normalize_role(new.role) = 'admin'
       and not public.ss_can_bootstrap_org_membership(new.organization_id, new.user_id)
       and not (new.user_id = auth.uid() and exists (
         select 1 from public.organization_invitations oi
         where oi.organization_id = new.organization_id and oi.status = 'pending'
           and lower(oi.email) = public.ss_auth_email() and public.ss_normalize_role(oi.role) = 'admin'))
    then
      raise exception 'Only admins can add admins' using errcode = '42501';
    end if;
    return new;
  end if;

  if (new.role is distinct from old.role
        and (public.ss_normalize_role(new.role) = 'admin' or public.ss_normalize_role(old.role) = 'admin'))
     or (old.user_id = auth.uid()
        and (new.role is distinct from old.role or new.permissions is distinct from old.permissions))
  then
    raise exception 'Only admins can change admin roles or their own role' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.ss_guard_role_changes() from public, anon, authenticated;

drop trigger if exists ss_guard_role_changes on public.user_organizations;
create trigger ss_guard_role_changes before insert or update on public.user_organizations
  for each row execute function public.ss_guard_role_changes();

drop trigger if exists ss_guard_role_changes on public.organization_invitations;
create trigger ss_guard_role_changes before insert or update on public.organization_invitations
  for each row execute function public.ss_guard_role_changes();
