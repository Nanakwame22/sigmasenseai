-- Agent autonomy: admins can let a few low-risk agent actions run without
-- approval, each switched on separately, with a 24-hour undo.
--
-- Allowed kinds: 'dismiss_alerts' (alert triage: stale, glitch, duplicate
-- alerts) and 'create_action_item' (early warning). Everything else always
-- needs a person's approval. ai_settings.autonomy records, per kind, who
-- switched it on and when; that admin is named in the audit log of every
-- automatic action. Automatic actions keep what is needed to undo them.

alter table public.ai_settings add column if not exists autonomy jsonb not null default '{}'::jsonb;

alter table public.ai_investigation_actions
  add column if not exists auto_executed boolean not null default false,
  add column if not exists undo_until timestamptz,
  add column if not exists undo jsonb,
  add column if not exists undone_at timestamptz,
  add column if not exists undone_by uuid;

-- Switch automatic mode for one kind (admins only, through the existing
-- "ai_settings: admins change" policy: security invoker).
create or replace function public.ss_set_autonomy(p_org uuid, p_kind text, p_on boolean)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  result jsonb;
  entry jsonb := case when p_on
    then jsonb_build_object(p_kind, jsonb_build_object('mode', 'auto', 'set_by', auth.uid(), 'set_at', now()))
    else jsonb_build_object(p_kind, jsonb_build_object('mode', 'approve', 'set_by', auth.uid(), 'set_at', now())) end;
begin
  if p_kind not in ('dismiss_alerts', 'create_action_item') then
    raise exception 'That action always needs approval.' using errcode = '22023';
  end if;
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  insert into public.ai_settings as s (organization_id, autonomy)
  values (p_org, entry)
  on conflict (organization_id) do update
    set autonomy = coalesce(s.autonomy, '{}'::jsonb) || entry, updated_at = now()
  returning autonomy into result;
  return result;
end;
$$;

revoke all on function public.ss_set_autonomy(uuid, text, boolean) from public, anon;
grant execute on function public.ss_set_autonomy(uuid, text, boolean) to authenticated;
