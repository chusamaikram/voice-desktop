-- Admin dashboard: usage across all users, per UTC day. Server-only.
create or replace function public.admin_usage_daily(p_days integer)
returns table (
  day date,
  audio_ms bigint,
  sessions bigint,
  active_users bigint,
  errors bigint
)
language sql
stable
set search_path = ''
as $$
  select (started_at at time zone 'utc')::date as day,
         coalesce(sum(audio_ms), 0)::bigint,
         count(*)::bigint,
         count(distinct user_id)::bigint,
         count(*) filter (where outcome = 'error')::bigint
  from public.usage_events
  where started_at >= ((now() at time zone 'utc')::date - (greatest(least(p_days, 366), 1) - 1))
  group by 1
  order by 1;
$$;

revoke all on function public.admin_usage_daily(integer) from public, anon, authenticated;
grant execute on function public.admin_usage_daily(integer) to service_role;
