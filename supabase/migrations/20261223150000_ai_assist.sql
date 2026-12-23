-- Built-in AI (OpenAI, called only from the ai-assist edge function).
--
--   ai_settings   per-organization switch and daily request limit
--   ai_usage      one row per AI request: who, what, tokens, cost, outcome
--   alerts.ai_explanation / ai_explained_at   saved "Explain this alert"
--                 result, so asking again costs nothing
--   ss_ai_quota(org)   what the organization has used today and has left

create table if not exists public.ai_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  enabled boolean not null default true,
  daily_limit integer not null default 50 check (daily_limit between 0 and 100000),
  updated_at timestamptz not null default now()
);
alter table public.ai_settings enable row level security;

drop policy if exists "ai_settings: members read" on public.ai_settings;
create policy "ai_settings: members read" on public.ai_settings
  for select to authenticated using (public.ss_is_org_member(organization_id));
drop policy if exists "ai_settings: admins change" on public.ai_settings;
create policy "ai_settings: admins change" on public.ai_settings
  for all to authenticated
  using (public.ss_can_manage_integrations(organization_id))
  with check (public.ss_can_manage_integrations(organization_id));

create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid,
  feature text not null,                 -- 'explain_alert' | 'ask'
  model text,
  input_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  output_tokens integer not null default 0,
  reasoning_tokens integer not null default 0,
  tool_calls integer not null default 0,
  cost_usd numeric(10, 5) not null default 0,
  status text not null default 'ok',     -- 'ok' | 'error' | 'limited'
  error text,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_org_day on public.ai_usage (organization_id, created_at desc);
alter table public.ai_usage enable row level security;

-- Members can see their organization's AI usage; only the edge function
-- (service role) writes it.
drop policy if exists "ai_usage: members read" on public.ai_usage;
create policy "ai_usage: members read" on public.ai_usage
  for select to authenticated using (public.ss_is_org_member(organization_id));

alter table public.alerts add column if not exists ai_explanation jsonb;
alter table public.alerts add column if not exists ai_explained_at timestamptz;

create or replace function public.ss_ai_quota(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_enabled boolean;
  v_limit integer;
  v_used integer;
begin
  if public.ss_is_app_user_request() then
    perform public.ss_require_org_member(p_org);
  end if;
  select coalesce(s.enabled, true), coalesce(s.daily_limit, 50)
    into v_enabled, v_limit
    from (select 1) d left join public.ai_settings s on s.organization_id = p_org;
  select count(*) into v_used
    from public.ai_usage u
   where u.organization_id = p_org
     and u.status <> 'limited'
     and u.created_at >= date_trunc('day', now());
  return jsonb_build_object(
    'enabled', v_enabled,
    'daily_limit', v_limit,
    'used_today', v_used,
    'remaining', greatest(v_limit - v_used, 0)
  );
end;
$$;
revoke all on function public.ss_ai_quota(uuid) from public, anon;
grant execute on function public.ss_ai_quota(uuid) to authenticated, service_role;
