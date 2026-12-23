-- Integration setup: each organization creates its own integration key.
--
-- Keys are generated in the database and stored only as a SHA-256 hash. The
-- plain key is returned once, to the integration manager who created or
-- rotated it, and never stored. The receiver hashes the x-api-key header
-- and compares hashes.

alter table public.cpi_integration_configs
  add column if not exists api_key_hash text,
  add column if not exists key_hint text,
  add column if not exists last_received_at timestamptz,
  add column if not exists key_created_at timestamptz;

-- Plain keys are no longer stored.
alter table public.cpi_integration_configs alter column api_key drop not null;

create index if not exists idx_cpi_integration_configs_key_hash on public.cpi_integration_configs (api_key_hash);

create or replace function public.ss_setup_integration(p_org uuid, p_integration_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text;
  v_existing boolean;
begin
  if auth.uid() is null or not ss_can_manage_integrations(p_org) then
    raise exception 'Only integration managers can set up integrations' using errcode = '42501';
  end if;
  if p_integration_id is null or p_integration_id !~ '^[a-z0-9][a-z0-9-]{1,40}$' then
    raise exception 'Unknown integration' using errcode = '22023';
  end if;

  v_key := encode(gen_random_bytes(32), 'hex');
  select exists (
    select 1 from cpi_integration_configs where organization_id = p_org and integration_id = p_integration_id
  ) into v_existing;

  insert into cpi_integration_configs (organization_id, integration_id, api_key, api_key_hash, key_hint,
                                       key_created_at, status, encryption_status, created_at, updated_at)
  values (p_org, p_integration_id, null, encode(digest(v_key, 'sha256'), 'hex'), right(v_key, 4),
          now(), 'pending', 'hashed', now(), now())
  on conflict (organization_id, integration_id) do update
    set api_key = null,
        api_key_hash = excluded.api_key_hash,
        key_hint = excluded.key_hint,
        key_created_at = now(),
        -- A new key means senders must be updated before data flows again.
        status = 'pending',
        encryption_status = 'hashed',
        updated_at = now();

  return jsonb_build_object('api_key', v_key, 'key_hint', right(v_key, 4), 'rotated', v_existing);
end;
$$;

revoke all on function public.ss_setup_integration(uuid, text) from public, anon;
grant execute on function public.ss_setup_integration(uuid, text) to authenticated;
