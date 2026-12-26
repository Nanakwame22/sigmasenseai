-- Move pg_net out of the public schema (Supabase advisor: extension_in_public).
--
-- pg_net can't be relocated, so it is dropped and created again in the
-- extensions schema. Its functions and tables stay in the net schema, so the
-- cron jobs and ss_test_webhook, which call net.http_post by name, keep
-- working. Supabase's issue_pg_net_access event trigger grants the same access
-- again. Stored responses in net._http_response (kept for a few hours by
-- pg_net anyway) are lost; run this when net.http_request_queue is empty.
drop extension if exists pg_net;
create extension pg_net schema extensions;
