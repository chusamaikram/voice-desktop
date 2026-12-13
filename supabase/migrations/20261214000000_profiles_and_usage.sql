-- Voice: user profiles and per-dictation usage.
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor.
-- Privacy: no transcript text is ever stored, only sizes and timings.

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Signed-in users may read only their own profile. There are no insert,
-- update or delete policies: only the server (service role) writes.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- Create a profile for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this migration.
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- ---------- usage_events ----------
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  audio_ms integer not null check (audio_ms >= 0),
  output_chars integer not null default 0 check (output_chars >= 0),
  mode text not null check (mode in ('instant', 'enhanced')),
  enhanced boolean not null default false,
  stt_latency_ms integer check (stt_latency_ms >= 0),
  enhance_latency_ms integer check (enhance_latency_ms >= 0),
  outcome text not null check (outcome in ('ok', 'cancelled', 'error', 'timeout'))
);

create index if not exists usage_events_user_started_idx
  on public.usage_events (user_id, started_at desc);
create index if not exists usage_events_started_idx
  on public.usage_events (started_at desc);

alter table public.usage_events enable row level security;

drop policy if exists "usage_select_own" on public.usage_events;
create policy "usage_select_own" on public.usage_events
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- server-only summary functions ----------
-- These take a user id as a parameter, so they must never be callable by
-- clients (a user could pass someone else's id). Execute is granted to the
-- service role only.

create or replace function public.usage_audio_ms_since(p_user uuid, p_since timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(audio_ms), 0)::bigint
  from public.usage_events
  where user_id = p_user and started_at >= p_since;
$$;

create or replace function public.usage_daily(p_user uuid, p_days integer)
returns table (day date, audio_ms bigint, sessions bigint, output_chars bigint)
language sql
stable
set search_path = ''
as $$
  select (started_at at time zone 'utc')::date as day,
         coalesce(sum(audio_ms), 0)::bigint,
         count(*)::bigint,
         coalesce(sum(output_chars), 0)::bigint
  from public.usage_events
  where user_id = p_user
    and started_at >= ((now() at time zone 'utc')::date - (greatest(least(p_days, 366), 1) - 1))
  group by 1
  order by 1;
$$;

revoke all on function public.usage_audio_ms_since(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.usage_daily(uuid, integer) from public, anon, authenticated;
grant execute on function public.usage_audio_ms_since(uuid, timestamptz) to service_role;
grant execute on function public.usage_daily(uuid, integer) to service_role;

-- ---------- admins ----------
-- Admin rights live in auth app_metadata (users cannot edit it). Grant with:
--   update auth.users
--   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'
--   where email = '<admin email>';
-- The user must sign in again to get a token with the new role.
