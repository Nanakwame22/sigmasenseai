-- Organization admins manage their own AI switch from Organization settings.
-- They can turn AI off and lower the daily limit, but raising it above the
-- standard 50 requests a day raises SigmaSense's OpenAI bill, so only the
-- service role (SigmaSense staff) can set more.
create or replace function public.ss_ai_settings_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if public.ss_is_app_user_request() and new.daily_limit > 50
     and (tg_op = 'INSERT' or new.daily_limit > coalesce(old.daily_limit, 50)) then
    raise exception 'The daily AI limit can be at most 50. Contact SigmaSense to raise it.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ss_ai_settings_guard on public.ai_settings;
create trigger ss_ai_settings_guard
  before insert or update on public.ai_settings
  for each row execute function public.ss_ai_settings_guard();
