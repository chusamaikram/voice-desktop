-- Admin-managed app settings (plan 0003). One row only. Server-only access:
-- the desktop app and dashboard read/write it through the Voice API, which
-- validates every change.
create table if not exists public.app_config (
  id boolean primary key default true check (id),
  free_daily_minutes integer not null default 30 check (free_daily_minutes between 1 and 1440),
  pro_daily_minutes integer not null default 600 check (pro_daily_minutes between 1 and 1440),
  languages text[] not null default array['en', 'multi']
    check (cardinality(languages) between 1 and 200),
  enhance_enabled boolean not null default true,
  enhance_styles text[] not null default array['natural', 'professional', 'casual', 'email']
    check (enhance_styles <@ array['natural', 'professional', 'casual', 'email']),
  default_mode text not null default 'instant' check (default_mode in ('instant', 'enhanced')),
  default_style text not null default 'natural'
    check (default_style in ('natural', 'professional', 'casual', 'email')),
  default_language text not null default 'en',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

insert into public.app_config (id) values (true) on conflict (id) do nothing;

alter table public.app_config enable row level security;
revoke all on table public.app_config from anon, authenticated;
grant select, insert, update on table public.app_config to service_role;
