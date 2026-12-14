-- Explicit table privileges for the Supabase API roles.
--
-- Newer Supabase projects don't grant anon/authenticated/service_role access
-- to tables created in SQL, so the server got "42501 permission denied" on
-- public.profiles. Grant exactly what the design needs and nothing more:
--   service_role (server only): read/write profiles, write usage
--   authenticated (signed-in users): read; RLS limits them to their own rows
--   anon (signed out): nothing
-- Safe to run more than once.

grant usage on schema public to authenticated, service_role;

-- profiles
revoke all on table public.profiles from anon;
grant select on table public.profiles to authenticated;
grant select, insert, update on table public.profiles to service_role;

-- usage_events
revoke all on table public.usage_events from anon;
grant select on table public.usage_events to authenticated;
grant select, insert on table public.usage_events to service_role;
grant usage, select on sequence public.usage_events_id_seq to service_role;
