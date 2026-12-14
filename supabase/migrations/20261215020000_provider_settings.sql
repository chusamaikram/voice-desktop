-- Admin-managed STT/LLM provider settings (plan 0004). One row, server-only.
-- No row = the server uses its env settings (DEEPGRAM_*, GROQ_*).
-- provider_keys holds AES-256-GCM ciphertext per provider; the key that
-- decrypts it (PROVIDER_KEYS_SECRET) exists only in the server environment.
create table if not exists public.provider_settings (
  id boolean primary key default true check (id),
  stt_provider text not null default 'deepgram' check (stt_provider in ('deepgram')),
  stt_model text not null check (stt_model ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  llm_enabled boolean not null default true,
  llm_provider text not null
    check (llm_provider in ('groq', 'openai', 'openrouter', 'gemini', 'custom')),
  llm_model text not null check (char_length(llm_model) between 1 and 128),
  custom_base_url text check (custom_base_url is null or custom_base_url like 'https://%'),
  provider_keys jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.provider_settings enable row level security;
revoke all on table public.provider_settings from anon, authenticated;
grant select, insert, update on table public.provider_settings to service_role;

-- Dashboard user stats: signups per UTC day (server-only, like the other functions).
create or replace function public.admin_signups_daily(p_days integer)
returns table (day date, signups bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select (p.created_at at time zone 'utc')::date as day, count(*) as signups
  from public.profiles p
  where p.created_at >= (now() at time zone 'utc')::date - (p_days - 1)
  group by 1
  order by 1;
$$;

revoke all on function public.admin_signups_daily(integer) from public, anon, authenticated;
grant execute on function public.admin_signups_daily(integer) to service_role;
