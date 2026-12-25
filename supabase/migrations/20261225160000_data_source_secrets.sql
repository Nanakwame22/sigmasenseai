-- Live data sources: keep API credentials out of reach of workspace members.
--
-- data_sources.connection_config is readable by every member (viewers too),
-- and the connection form saved API keys, passwords and custom header values
-- there. Now a trigger moves them into data_source_secrets, which has row-
-- level security and no policies: only the server (service role) reads it,
-- when it fetches the source. connection_config keeps only whether a key is
-- set (auth_key_set) and the custom header names. The form keeps working:
-- whatever it writes to auth_key_value / custom_headers is moved on save.
-- Writing an empty auth_key_value removes the stored key.

create table if not exists public.data_source_secrets (
  source_id uuid primary key references public.data_sources(id) on delete cascade deferrable initially deferred,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  auth_key_value text,
  custom_headers jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.data_source_secrets enable row level security;
revoke all on public.data_source_secrets from public, anon, authenticated;

create or replace function public.ss_data_source_secret_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  cfg jsonb := coalesce(new.connection_config, '{}'::jsonb);
  has_key boolean := cfg ? 'auth_key_value';
  has_headers boolean := cfg ? 'custom_headers';
  key_val text;
  headers jsonb;
  kept record;
begin
  if not (has_key or has_headers) then
    return new;
  end if;
  select auth_key_value, custom_headers into kept from public.data_source_secrets where source_id = new.id;
  key_val := case when has_key then nullif(btrim(coalesce(cfg->>'auth_key_value', '')), '') else kept.auth_key_value end;
  headers := case when has_headers then coalesce((
      select jsonb_agg(jsonb_build_object('key', h->>'key', 'value', h->>'value'))
      from jsonb_array_elements(case when jsonb_typeof(cfg->'custom_headers') = 'array' then cfg->'custom_headers' else '[]'::jsonb end) h
      where coalesce(h->>'key', '') <> '' and coalesce(h->>'value', '') <> ''
    ), '[]'::jsonb) else coalesce(kept.custom_headers, '[]'::jsonb) end;

  insert into public.data_source_secrets as s (source_id, organization_id, auth_key_value, custom_headers, updated_at)
  values (new.id, new.organization_id, key_val, headers, now())
  on conflict (source_id) do update
    set auth_key_value = excluded.auth_key_value, custom_headers = excluded.custom_headers,
        organization_id = excluded.organization_id, updated_at = now();

  new.connection_config := (cfg - 'auth_key_value' - 'custom_headers')
    || jsonb_build_object(
      'auth_key_set', key_val is not null,
      'custom_header_names', coalesce((select jsonb_agg(h->>'key') from jsonb_array_elements(headers) h), '[]'::jsonb)
    );
  return new;
end;
$$;

revoke all on function public.ss_data_source_secret_guard() from public, anon, authenticated;

drop trigger if exists ss_data_source_secret_guard on public.data_sources;
create trigger ss_data_source_secret_guard
  before insert or update of connection_config on public.data_sources
  for each row execute function public.ss_data_source_secret_guard();

-- Move any credentials already saved.
update public.data_sources set connection_config = connection_config
where connection_config ? 'auth_key_value' or connection_config ? 'custom_headers';
