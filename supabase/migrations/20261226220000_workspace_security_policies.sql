-- Workspace security settings that are enforced, not just stored.
--
-- The Organization page saved four options nothing checked: require
-- two-factor, password expiry, an IP allow-list and data retention. This makes
-- the database enforce them:
--
--   * Access checks. A member who is missing a required second factor, whose
--     password has expired, or who connects from outside the allow-list is
--     treated as not a member: ss_is_org_member, ss_get_org_membership (and
--     the ss_can_* checks built on it), ss_require_org_member, and the
--     user_organizations read rule that ~70 older policies query directly all
--     apply the same check. Inactive memberships no longer count there either.
--   * ss_my_memberships / ss_my_access let the app show a blocked member
--     why they are blocked and how to fix it.
--   * A settings guard rejects values that would lock the admin out (an
--     allow-list without their own address, requiring two-factor before they
--     use it) or that are out of range, and records every change in the audit
--     log.
--   * Data retention is off until an admin turns it on. A daily job then
--     deletes readings, activity logs and finished AI investigations older
--     than the chosen periods and logs what it removed. Audit and PHI access
--     logs are never deleted by it.

-- ---------------------------------------------------------------------------
-- When each user last set their password.
create table if not exists public.user_security (
  user_id uuid primary key references auth.users(id) on delete cascade,
  password_changed_at timestamptz not null default now()
);
alter table public.user_security enable row level security;
drop policy if exists "user_security: read own" on public.user_security;
create policy "user_security: read own" on public.user_security
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.user_security from anon, authenticated;

-- Expiry was never enforced, so everyone starts today rather than being
-- locked out the moment this ships.
insert into public.user_security (user_id, password_changed_at)
select id, now() from auth.users
on conflict (user_id) do nothing;

create or replace function public.ss_track_password_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.encrypted_password is distinct from old.encrypted_password then
    insert into public.user_security (user_id, password_changed_at) values (new.id, now())
    on conflict (user_id) do update set password_changed_at = excluded.password_changed_at;
  end if;
  return new;
end;
$$;
revoke all on function public.ss_track_password_change() from public, anon, authenticated;
drop trigger if exists ss_track_password_change on auth.users;
create trigger ss_track_password_change after insert or update of encrypted_password on auth.users
  for each row execute function public.ss_track_password_change();

-- ---------------------------------------------------------------------------
-- The caller's address.
--
-- Browsers reach the database through the API gateway, which sets
-- cf-connecting-ip (clients cannot override it). Edge functions calling the
-- database for a user arrive from Supabase's own address, so they forward the
-- user's address in x-ss-client-ip, signed with a key only the server holds.
-- An unsigned or wrongly signed forward is ignored. Signatures cover the
-- address, the user and a five-minute window (one window either side is
-- accepted for clock skew).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'ss_ip_forward_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ss_ip_forward_key',
      'Signs client addresses that edge functions forward to the database');
  end if;
end $$;

create or replace function public.ss_ip_forward_key()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'ss_ip_forward_key' limit 1;
$$;
revoke all on function public.ss_ip_forward_key() from public, anon, authenticated;
grant execute on function public.ss_ip_forward_key() to service_role;

create or replace function public.ss_try_inet(v text)
returns inet language plpgsql immutable set search_path = public, pg_temp as $$
begin
  return nullif(btrim(v), '')::inet;
exception when others then
  return null;
end;
$$;

create or replace function public.ss_request_ip()
returns inet language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  raw text := nullif(current_setting('request.headers', true), '');
  h jsonb;
  fwd text;
  sig text;
  k text;
  bucket bigint := floor(extract(epoch from now()) / 300);
begin
  if raw is null then return null; end if;
  h := raw::jsonb;
  fwd := h->>'x-ss-client-ip';
  sig := h->>'x-ss-ip-sig';
  if fwd is not null and sig is not null and auth.uid() is not null then
    k := public.ss_ip_forward_key();
    if k is not null and sig in (
      encode(extensions.hmac(fwd || '|' || auth.uid()::text || '|' || bucket::text, k, 'sha256'), 'hex'),
      encode(extensions.hmac(fwd || '|' || auth.uid()::text || '|' || (bucket - 1)::text, k, 'sha256'), 'hex'),
      encode(extensions.hmac(fwd || '|' || auth.uid()::text || '|' || (bucket + 1)::text, k, 'sha256'), 'hex')
    ) then
      return public.ss_try_inet(fwd);
    end if;
  end if;
  return coalesce(public.ss_try_inet(h->>'cf-connecting-ip'),
                  public.ss_try_inet(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)));
exception when others then
  return null;
end;
$$;
revoke all on function public.ss_request_ip() from public, anon;
grant execute on function public.ss_request_ip() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- What stops this user using this workspace right now: 'two_factor' (the
-- workspace requires a code, or the user turned two-factor on and this session
-- hasn't entered one), 'password_expired', 'ip_blocked'. Empty means fine.
create or replace function public.ss_int_setting(v jsonb, fallback int)
returns int language sql immutable as $$
  select case when jsonb_typeof(v) = 'number' then v::text::numeric::int
              when jsonb_typeof(v) = 'string' and v #>> '{}' ~ '^\s*\d+\s*$' then (v #>> '{}')::int
              else fallback end;
$$;

create or replace function public.ss_access_problems(p_org uuid, p_user uuid, p_ip inet, p_aal text)
returns text[] language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  sec jsonb;
  problems text[] := '{}';
  expiry int;
  changed timestamptz;
  list jsonb;
begin
  select coalesce(o.settings->'security', '{}'::jsonb) into sec from organizations o where o.id = p_org;
  sec := coalesce(sec, '{}'::jsonb);

  -- A code is needed when the workspace requires it, and also whenever the
  -- user has turned two-factor on for their own account: otherwise a stolen
  -- password alone would still open their data.
  if coalesce(p_aal, 'aal1') <> 'aal2' and (
       coalesce(sec->>'two_factor_required', 'false') = 'true'
       or exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified')) then
    problems := array_append(problems, 'two_factor');
  end if;

  expiry := public.ss_int_setting(sec->'password_expiry_days', 0);
  if expiry > 0 then
    select us.password_changed_at into changed
    from user_security us join auth.users u on u.id = us.user_id
    where us.user_id = p_user and coalesce(u.encrypted_password, '') <> '';
    if changed is not null and changed < now() - make_interval(days => expiry) then
      problems := array_append(problems, 'password_expired');
    end if;
  end if;

  list := sec->'ip_whitelist';
  if jsonb_typeof(list) = 'array' and jsonb_array_length(list) > 0 then
    if p_ip is null or not exists (
      select 1 from jsonb_array_elements_text(list) e
      where public.ss_try_inet(e) is not null and p_ip <<= public.ss_try_inet(e)
    ) then
      problems := array_append(problems, 'ip_blocked');
    end if;
  end if;

  return problems;
end;
$$;
revoke all on function public.ss_access_problems(uuid, uuid, inet, text) from public, anon, authenticated;
grant execute on function public.ss_access_problems(uuid, uuid, inet, text) to service_role;

-- The same check for the current request, remembered for the rest of the
-- request so row-by-row policies don't repeat it.
create or replace function public.ss_org_access_ok(p_org uuid)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  k text;
  v text;
  ok boolean;
begin
  if p_org is null or auth.uid() is null then return false; end if;
  k := 'ss.access_' || replace(p_org::text, '-', '') || '_' || replace(auth.uid()::text, '-', '');
  v := current_setting(k, true);
  if v = 't' then return true; end if;
  if v = 'f' then return false; end if;
  ok := cardinality(public.ss_access_problems(p_org, auth.uid(), public.ss_request_ip(), auth.jwt()->>'aal')) = 0;
  perform set_config(k, case when ok then 't' else 'f' end, true);
  return ok;
end;
$$;
revoke all on function public.ss_org_access_ok(uuid) from public, anon;
grant execute on function public.ss_org_access_ok(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Membership checks now include the access check.
create or replace function public.ss_is_org_member(target_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_organizations uo
    where uo.organization_id = target_org and uo.user_id = auth.uid()
      and coalesce(uo.status, 'active') = 'active'
  ) and public.ss_org_access_ok(target_org);
$$;

create or replace function public.ss_get_org_membership(target_org uuid)
returns table(normalized_role text, permissions jsonb) language sql stable security definer set search_path = public as $$
  select public.ss_normalize_role(uo.role::text) as normalized_role,
         coalesce(uo.permissions, '{}'::jsonb) as permissions
  from public.user_organizations uo
  where uo.organization_id = target_org and uo.user_id = auth.uid()
    and coalesce(uo.status, 'active') = 'active'
    and public.ss_org_access_ok(target_org)
  order by uo.created_at asc
  limit 1;
$$;

create or replace function public.ss_is_member_of_org_text(p_org text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_organizations uo
    where uo.organization_id::text = p_org and uo.user_id = auth.uid()
      and coalesce(uo.status, 'active') = 'active'
      and public.ss_org_access_ok(uo.organization_id)
  );
$$;

create or replace function public.ss_require_org_member(p_org uuid, p_admin boolean default false)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (
    select 1 from user_organizations uo
    where uo.user_id = auth.uid()
      and uo.organization_id = p_org
      and coalesce(uo.status, 'active') = 'active'
      and (not p_admin or lower(coalesce(uo.role, '')) in ('owner', 'admin'))
  ) then
    raise exception 'Not allowed for this workspace' using errcode = '42501';
  end if;
  if not public.ss_org_access_ok(p_org) then
    raise exception 'This workspace''s security settings block this session' using errcode = '42501';
  end if;
end;
$$;

-- The read rule on user_organizations is what the older policies rely on
-- ("organization_id in (select organization_id from user_organizations where
-- user_id = auth.uid())"), so the check goes here too. Your own membership
-- stays readable through ss_my_memberships.
drop policy if exists user_organizations_select on public.user_organizations;
create policy user_organizations_select on public.user_organizations
  for select to authenticated
  using (
    (user_id = auth.uid() and coalesce(status, 'active') = 'active' and public.ss_org_access_ok(organization_id))
    or public.ss_is_org_member(organization_id)
  );

-- ---------------------------------------------------------------------------
-- For the app: your memberships and, for each, what (if anything) blocks you.
create or replace function public.ss_my_memberships()
returns table(membership jsonb, organization jsonb, problems text[])
language sql stable security definer set search_path = public as $$
  select to_jsonb(uo),
         to_jsonb(o),
         public.ss_access_problems(uo.organization_id, auth.uid(), public.ss_request_ip(), auth.jwt()->>'aal')
  from user_organizations uo
  join organizations o on o.id = uo.organization_id
  where uo.user_id = auth.uid() and coalesce(uo.status, 'active') = 'active'
  order by uo.created_at asc;
$$;
revoke all on function public.ss_my_memberships() from public, anon;
grant execute on function public.ss_my_memberships() to authenticated;

create or replace function public.ss_my_access(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  sec jsonb;
  changed timestamptz;
  has_pw boolean;
  expiry int;
begin
  if not exists (select 1 from user_organizations uo where uo.organization_id = p_org and uo.user_id = auth.uid()
                 and coalesce(uo.status, 'active') = 'active') then
    return null;
  end if;
  select coalesce(o.settings->'security', '{}'::jsonb) into sec from organizations o where o.id = p_org;
  select us.password_changed_at, coalesce(u.encrypted_password, '') <> '' into changed, has_pw
  from auth.users u left join user_security us on us.user_id = u.id where u.id = auth.uid();
  expiry := public.ss_int_setting(sec->'password_expiry_days', 0);
  return jsonb_build_object(
    'problems', to_jsonb(public.ss_access_problems(p_org, auth.uid(), public.ss_request_ip(), auth.jwt()->>'aal')),
    'ip', host(public.ss_request_ip()),
    'aal', coalesce(auth.jwt()->>'aal', 'aal1'),
    'two_factor_required', coalesce(sec->>'two_factor_required', 'false') = 'true',
    'two_factor_enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'),
    'has_password', has_pw,
    'password_changed_at', changed,
    'password_expires_at', case when expiry > 0 and has_pw and changed is not null then changed + make_interval(days => expiry) end,
    'session_timeout_minutes', public.ss_int_setting(sec->'session_timeout', 30)
  );
end;
$$;
revoke all on function public.ss_my_access(uuid) from public, anon;
grant execute on function public.ss_my_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Settings guard: valid values only, no self-lockout, every change audited.
create or replace function public.ss_guard_org_security_settings()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  os jsonb := coalesce(old.settings->'security', '{}'::jsonb);
  ns jsonb := coalesce(new.settings->'security', '{}'::jsonb);
  odr jsonb := coalesce(old.settings->'data_retention', '{}'::jsonb);
  ndr jsonb := coalesce(new.settings->'data_retention', '{}'::jsonb);
  list jsonb;
  entry text;
  ip inet;
  n int;
begin
  if not public.ss_is_app_user_request() then return new; end if;
  if os = ns and odr = ndr then return new; end if;

  n := public.ss_int_setting(ns->'session_timeout', 30);
  if n < 5 or n > 720 then
    raise exception 'Session timeout must be between 5 and 720 minutes' using errcode = '22023';
  end if;

  n := public.ss_int_setting(ns->'password_expiry_days', 0);
  if n <> 0 and (n < 30 or n > 365) then
    raise exception 'Password expiry must be 0 (never) or between 30 and 365 days' using errcode = '22023';
  end if;

  if coalesce(ns->>'two_factor_required', 'false') = 'true'
     and coalesce(os->>'two_factor_required', 'false') <> 'true'
     and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2' then
    raise exception 'Turn on two-factor for your own account and sign in with it before requiring it for everyone'
      using errcode = '22023';
  end if;

  list := ns->'ip_whitelist';
  if list is not null and jsonb_typeof(list) <> 'array' then
    raise exception 'The IP allow-list must be a list' using errcode = '22023';
  end if;
  if jsonb_typeof(list) = 'array' and jsonb_array_length(list) > 0 and list is distinct from os->'ip_whitelist' then
    if jsonb_array_length(list) > 100 then
      raise exception 'The IP allow-list can hold up to 100 entries' using errcode = '22023';
    end if;
    for entry in select jsonb_array_elements_text(list) loop
      if public.ss_try_inet(entry) is null then
        raise exception '"%" is not an IP address or range (for example 203.0.113.7 or 203.0.113.0/24)', entry
          using errcode = '22023';
      end if;
    end loop;
    ip := public.ss_request_ip();
    if ip is null or not exists (select 1 from jsonb_array_elements_text(list) e where ip <<= public.ss_try_inet(e)) then
      raise exception 'The allow-list must include your current address (%), or you would lock yourself out',
        coalesce(host(ip), 'unknown') using errcode = '22023';
    end if;
  end if;

  if coalesce(ndr->>'enabled', 'false') = 'true' then
    if public.ss_int_setting(ndr->'metrics_days', 0) < 365 then
      raise exception 'Keep metric readings for at least 365 days' using errcode = '22023';
    end if;
    if public.ss_int_setting(ndr->'logs_days', 0) < 90 then
      raise exception 'Keep activity logs for at least 90 days' using errcode = '22023';
    end if;
    if public.ss_int_setting(ndr->'reports_days', 0) < 90 then
      raise exception 'Keep AI investigations for at least 90 days' using errcode = '22023';
    end if;
    if coalesce(odr->>'enabled', 'false') <> 'true' then
      new.settings := jsonb_set(new.settings, '{data_retention,enabled_by}', to_jsonb(auth.uid()::text));
      new.settings := jsonb_set(new.settings, '{data_retention,enabled_at}', to_jsonb(now()));
    end if;
  end if;

  insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, severity, description, details)
  values (new.id, auth.uid(), 'organization.security_settings_changed', 'organization', new.id,
          'warning', 'Security or data retention settings changed',
          jsonb_build_object('security_before', os, 'security_after', new.settings->'security',
                             'retention_before', odr, 'retention_after', new.settings->'data_retention'));
  return new;
end;
$$;
revoke all on function public.ss_guard_org_security_settings() from public, anon, authenticated;
drop trigger if exists ss_guard_org_security_settings on public.organizations;
create trigger ss_guard_org_security_settings before update of settings on public.organizations
  for each row execute function public.ss_guard_org_security_settings();

-- ---------------------------------------------------------------------------
-- Data retention.
create or replace function public.ss_retention_counts(p_org uuid, p_metrics int, p_logs int, p_reports int)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'metric_readings', (select count(*) from metric_data where organization_id = p_org
                          and "timestamp" < now() - make_interval(days => p_metrics)),
    'webhook_deliveries', (select count(*) from webhook_deliveries where organization_id = p_org
                          and status in ('sent', 'failed') and created_at < now() - make_interval(days => p_logs)),
    'webhook_logs', (select count(*) from webhook_logs l join webhooks w on w.id = l.webhook_id
                          where w.organization_id = p_org and l.created_at < now() - make_interval(days => p_logs)),
    'data_cleaning_logs', (select count(*) from data_cleaning_logs where organization_id = p_org
                          and executed_at < now() - make_interval(days => p_logs)),
    'ai_usage', (select count(*) from ai_usage where organization_id = p_org
                          and created_at < now() - make_interval(days => p_logs)),
    'ai_investigations', (select count(*) from ai_investigations i where i.organization_id = p_org
                          and i.status in ('completed', 'failed') and i.created_at < now() - make_interval(days => p_reports)
                          and not exists (select 1 from ai_investigation_actions a where a.investigation_id = i.id and a.status = 'proposed'))
  );
$$;
revoke all on function public.ss_retention_counts(uuid, int, int, int) from public, anon, authenticated;

-- What the chosen periods would delete today (admins only), for the confirm step.
create or replace function public.ss_retention_preview(p_org uuid, p_metrics int, p_logs int, p_reports int)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.ss_get_org_membership(p_org) m where m.normalized_role = 'admin') then
    raise exception 'Only admins can preview data retention' using errcode = '42501';
  end if;
  return public.ss_retention_counts(p_org, greatest(p_metrics, 365), greatest(p_logs, 90), greatest(p_reports, 90));
end;
$$;
revoke all on function public.ss_retention_preview(uuid, int, int, int) from public, anon;
grant execute on function public.ss_retention_preview(uuid, int, int, int) to authenticated;

create or replace function public.ss_apply_retention()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o record;
  dr jsonb;
  m int; l int; r int;
  counts jsonb;
  done jsonb := '[]'::jsonb;
  n1 bigint; n2 bigint; n3 bigint; n4 bigint; n5 bigint; n6 bigint;
  actor uuid;
begin
  for o in select id, created_by, settings from organizations
           where coalesce(settings->'data_retention'->>'enabled', 'false') = 'true' loop
    dr := o.settings->'data_retention';
    m := greatest(public.ss_int_setting(dr->'metrics_days', 0), 365);
    l := greatest(public.ss_int_setting(dr->'logs_days', 0), 90);
    r := greatest(public.ss_int_setting(dr->'reports_days', 0), 90);

    delete from metric_data where organization_id = o.id and "timestamp" < now() - make_interval(days => m);
    get diagnostics n1 = row_count;
    delete from webhook_deliveries where organization_id = o.id and status in ('sent', 'failed')
      and created_at < now() - make_interval(days => l);
    get diagnostics n2 = row_count;
    delete from webhook_logs lg using webhooks w where w.id = lg.webhook_id and w.organization_id = o.id
      and lg.created_at < now() - make_interval(days => l);
    get diagnostics n3 = row_count;
    delete from data_cleaning_logs where organization_id = o.id and executed_at < now() - make_interval(days => l);
    get diagnostics n4 = row_count;
    delete from ai_usage where organization_id = o.id and created_at < now() - make_interval(days => l);
    get diagnostics n5 = row_count;
    delete from ai_investigations i where i.organization_id = o.id and i.status in ('completed', 'failed')
      and i.created_at < now() - make_interval(days => r)
      and not exists (select 1 from ai_investigation_actions a where a.investigation_id = i.id and a.status = 'proposed');
    get diagnostics n6 = row_count;

    counts := jsonb_build_object('metric_readings', n1, 'webhook_deliveries', n2, 'webhook_logs', n3,
                                 'data_cleaning_logs', n4, 'ai_usage', n5, 'ai_investigations', n6);
    if n1 + n2 + n3 + n4 + n5 + n6 > 0 then
      actor := coalesce(nullif(dr->>'enabled_by', '')::uuid, o.created_by);
      if actor is not null then
        insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, severity, description, details)
        values (o.id, actor, 'data_retention.applied', 'organization', o.id, 'info',
                'Data older than the retention periods was deleted',
                jsonb_build_object('deleted', counts, 'metrics_days', m, 'logs_days', l, 'reports_days', r));
      end if;
    end if;
    done := done || jsonb_build_object('organization_id', o.id, 'deleted', counts);
  end loop;
  return done;
end;
$$;
revoke all on function public.ss_apply_retention() from public, anon, authenticated;

select cron.unschedule('sigmasense-data-retention')
where exists (select 1 from cron.job where jobname = 'sigmasense-data-retention');
select cron.schedule('sigmasense-data-retention', '41 3 * * *', 'select public.ss_apply_retention();');
