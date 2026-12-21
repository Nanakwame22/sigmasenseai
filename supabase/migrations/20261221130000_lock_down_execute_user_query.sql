-- execute_user_query(query_sql, query_user_id) runs arbitrary SELECT text as
-- its owner (postgres) via SECURITY DEFINER, bypassing all RLS. It was
-- callable by anon and authenticated through /rest/v1/rpc. No client code or
-- edge function calls it, so restrict it to service_role only.

revoke execute on function public.execute_user_query(text, uuid) from public, anon, authenticated;
grant execute on function public.execute_user_query(text, uuid) to service_role;

-- Pin search_path so a caller cannot shadow objects it references.
alter function public.execute_user_query(text, uuid) set search_path = public, pg_temp;
