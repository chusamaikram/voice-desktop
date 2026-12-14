# Voice: Project Guide

The complete reference for the Voice product: what each part does, how the parts talk to each other, where the code lives, which libraries are used and why, the database, the API, security, configuration, testing and deployment.

> Last updated: 2026-12-14. Keep this file current when you add a module, package, table, route or environment variable.

## Contents

1. [Product overview](#1-product-overview)
2. [Architecture](#2-architecture)
3. [Repository layout](#3-repository-layout)
4. [Desktop app (`apps/desktop`)](#4-desktop-app-appsdesktop)
5. [API server (`apps/server`)](#5-api-server-appsserver)
6. [Admin dashboard (`apps/dashboard`)](#6-admin-dashboard-appsdashboard)
7. [Marketing website (`apps/landing`)](#7-marketing-website-appslanding)
8. [Database (`supabase/`)](#8-database-supabase)
9. [API reference](#9-api-reference)
10. [Dictation protocol (WebSocket)](#10-dictation-protocol-websocket)
11. [Packages and libraries](#11-packages-and-libraries)
12. [Security model](#12-security-model)
13. [Configuration](#13-configuration)
14. [Local development](#14-local-development)
15. [Testing and quality](#15-testing-and-quality)
16. [Deployment](#16-deployment)
17. [Conventions](#17-conventions)
18. [Known limitations and roadmap](#18-known-limitations-and-roadmap)
19. [Glossary](#19-glossary)

---

## 1. Product overview

Voice is voice typing for Windows. A user presses a global shortcut in any app, speaks, and the words are typed live into the focused text field.

| Concept           | Meaning                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Instant mode**  | Types the transcript exactly as spoken, live, word by word.                                                                                                                                             |
| **Enhanced mode** | After you stop, an AI model rewrites the transcript in a chosen **style** (Natural, Professional, Casual, Email), then inserts it.                                                                      |
| **Pill**          | Small always-on-top window that shows listening state, a live waveform, a timer and cancel/close buttons. It can be dragged, remembers its position, and hides a moment after each dictation.           |
| **Plans**         | `free` and `pro`, each with a daily limit in minutes of audio, reset at 00:00 UTC. Admins set the limits.                                                                                               |
| **Admin**         | A user whose Supabase `app_metadata.role` is `admin`. Admins use the dashboard.                                                                                                                         |
| **Providers**     | Speech-to-text (Deepgram) and the LLM for Enhanced mode (Groq, OpenAI, OpenRouter, Google Gemini or any OpenAI-compatible service). Admins choose them in the dashboard; env settings are the fallback. |

**Who uses what**

- **End users:** desktop app only. They sign in with email, dictate, see their plan and today's usage, and choose mode, style, language and shortcut.
- **Admins:** web dashboard. They manage users and plans, see usage charts, set limits, languages, Enhanced-mode styles and new-user defaults, and choose AI providers, models and keys.
- **Visitors:** marketing website.

## 2. Architecture

```
            ┌──────────────────────── Windows PC ─────────────────────────┐
            │  Voice desktop (Tauri 2)                                    │
            │  Rust core: shortcut · mic (cpal) · live typing (enigo)     │
            │             · focus restore · Credential Manager (keyring)  │
            │  React UI:  main window (account, preferences) + pill       │
            └───────┬───────────────────────────────┬─────────────────────┘
       email code   │                               │ wss /v1/stt/stream
       sign-in      │                               │ https /v1/me, /v1/config
            ┌───────▼──────────┐          ┌─────────▼──────────────────────────┐
            │ Supabase Auth    │          │ Voice API (Fastify, Node.js)       │
            │ (JWT, OTP email) │◀─verify──│ auth · quotas · usage · config     │
            └──────────────────┘   JWKS   │ admin API · provider settings      │
            ┌──────────────────┐          │                                    │──▶ Deepgram (STT, WebSocket)
            │ Supabase Postgres│◀─────────│ service-role client                │──▶ LLM (OpenAI-compatible HTTPS)
            │ profiles, usage, │          └─────────▲──────────────────────────┘
            │ app_config, ...  │                    │ https /v1/admin/*
            └──────────────────┘          ┌─────────┴──────────┐   ┌───────────────────┐
                                          │ Admin dashboard    │   │ Marketing website │
                                          │ (static React SPA) │   │ (static HTML)     │
                                          └────────────────────┘   └───────────────────┘
```

**Key design decisions** (see `docs/decisions/` and `docs/plans/`):

- **All paid APIs are called only from the server.** The desktop never holds a Deepgram or LLM key; audio is proxied through the server ([0001](decisions/0001-audio-via-server-proxy.md)).
- **One WebSocket per dictation.** Audio goes up and partial/final text comes down on the same socket, so Enhanced mode adds no extra round trip.
- **Server-side policy.** Sign-in, disabled accounts, daily quota, one active dictation per user, allowed languages and styles are all enforced on the server, before the provider is called.
- **Admin-managed settings with env fallback.** Limits, languages, styles, defaults and AI providers live in Supabase and are edited in the dashboard. If those rows are missing or unreadable, the server falls back to its environment variables, so dictation keeps working.
- **No transcript storage.** Only sizes, durations and outcomes are recorded.

### Life of a dictation

1. **Start:** the user presses the shortcut. Rust records the foreground window (where text should go), shows the pill without stealing focus, starts the mic, and opens `wss://…/v1/stt/stream` with the user's access token.
2. **Checks before the upgrade:** the server verifies the token, then:
   - loads or creates the profile and refuses disabled accounts;
   - checks the daily quota and refuses a second concurrent dictation;
   - loads the cached admin config and provider settings.
3. **Start message:** the client sends `start` (sample rate, language, enhancement style). The server applies the admin policy (disabled language: refused; disabled style or Enhanced mode: plain text with a warning) and opens the STT upstream.
4. **Streaming:** the client streams 16-bit PCM chunks, and the server forwards them to Deepgram. Partial transcripts come back with a **stable** part (locked words) and an **interim** part. In Instant mode, Rust types the newly stable words immediately.
5. **Stop:** the client sends `stop`. The server flushes Deepgram and assembles the final transcript. In Enhanced mode it calls the LLM (5 s timeout; on failure it falls back to raw text with a warning).
6. **Final:** the server sends `final` and records a usage event (audio ms, chars, latencies, outcome; no text). The desktop finishes typing or inserts the enhanced text. The pill shows the result, then hides.

## 3. Repository layout

npm workspaces monorepo (`package.json` → `workspaces`).

```
voice-desktop/
├─ apps/
│  ├─ desktop/          Tauri 2 desktop app (Rust core + React UI)
│  ├─ server/           Fastify API: auth, dictation proxy, admin API
│  ├─ dashboard/        Admin web app (React SPA)
│  └─ landing/          Marketing website (static multi-page)
├─ supabase/
│  └─ migrations/       SQL migrations, applied in name order
├─ docs/
│  ├─ PROJECT_GUIDE.md  this file
│  ├─ deploy.md         Render + UptimeRobot deployment steps
│  ├─ provider-decisions.md
│  ├─ decisions/        architecture decision records (ADRs)
│  └─ plans/            approved implementation plans (0002–0006)
├─ render.yaml          Render Blueprint (API + dashboard + landing)
├─ eslint.config.js     one ESLint config for all TS/TSX
├─ .prettierrc*         formatting
├─ .gitleaksignore      verified false positives for the secret scanner
└─ package.json         workspaces, shared dev tools, root scripts
```

Root scripts: `dev:server`, `dev:desktop`, `dev:dashboard`, `dev:landing`, `build`, `build:web` (landing + dashboard into one site), `typecheck`, `test`, `lint`, `format`, `format:check`.

## 4. Desktop app (`apps/desktop`)

A Tauri 2 app: a Rust process owns everything native and security-sensitive, and two webviews render the UI.

```
apps/desktop/
├─ index.html              entry for both windows (#indicator → pill)
├─ src/                    React UI
│  ├─ main.tsx             picks <App/> (main window) or <Indicator/> (pill)
│  ├─ App.tsx              main window: account card, mic button, preferences, recent dictations
│  ├─ Account.tsx          email, plan badge, minutes used/left, reset time, retry
│  ├─ Indicator.tsx        the pill: phase dot, waveform, timer, cancel/close
│  ├─ SignIn.tsx           email → one-time code
│  ├─ ShortcutRecorder.tsx records a new global shortcut
│  ├─ types.ts             shared types mirrored from Rust (keep in sync)
│  ├─ hooks/
│  │  ├─ useAuth.ts        Supabase session → hands access token to Rust; keeps it fresh
│  │  ├─ useDictation.ts   subscribes to Rust events (phase, partial, result)
│  │  └─ useRemote.ts      GET /v1/me and /v1/config; refresh on focus and after dictation
│  └─ lib/
│     ├─ auth.ts           email/code validation, minutes formatting, Me type
│     ├─ prefs.ts          fits saved prefs to admin config; first-run defaults; reset time
│     ├─ format.ts         phase labels, history helpers
│     ├─ shortcut.ts       accelerator parsing/pretty print
│     ├─ wave.ts           waveform level history (attack/release smoothing)
│     ├─ secure-storage.ts Supabase storage adapter backed by Rust/Credential Manager
│     └─ supabase.ts       lazy Supabase client (main window only)
└─ src-tauri/              Rust core
   ├─ src/
   │  ├─ main.rs           binary entry
   │  ├─ lib.rs            app setup, windows, tray, commands, dictation orchestration
   │  ├─ state.rs          Phase state machine (idle → connecting → recording → … → success/error)
   │  ├─ audio.rs          microphone capture (cpal), resample to mono 16-bit PCM, levels
   │  ├─ stream.rs         WebSocket client to the server; HTTP error → friendly message
   │  ├─ typer.rs          live typing of stable words while recording (Instant mode)
   │  ├─ insert.rs         final text insertion via Unicode keystrokes (no clipboard)
   │  ├─ focus.rs          Win32: remember/restore target window, show/hide pill without focus
   │  ├─ settings.rs       user preferences JSON (no secrets); server URL fixed at build time
   │  └─ secure_store.rs   keyring wrapper, chunked values for Credential Manager size limit
   ├─ capabilities/        Tauri permission set for the two windows
   ├─ examples/secure_probe.rs  manual check of the Credential Manager round trip
   ├─ scripts/type-probe.ps1    manual typing test helper
   ├─ Cargo.toml           Rust dependencies (pinned)
   └─ tauri.conf.json      app config
```

**Windows and events**

- **Main window** (`main`): hidden to the tray on close; quit from the tray menu.
- **Indicator window** (`indicator`): transparent, borderless, always on top, can't take focus, skips the taskbar. It's shown with `SW_SHOWNOACTIVATE` and hidden with `SW_HIDE` (`focus.rs`), because Tauri's own show/hide would either steal focus or not notice the change.
- Rust emits `dictation://phase`, `dictation://partial`, `dictation://result`, and `dictation://level` (mic loudness, about 25 per second, to the pill only).

**Rust commands (called from the UI)**

| Command                                       | Purpose                                                  |
| --------------------------------------------- | -------------------------------------------------------- |
| `get_snapshot`                                | phase, settings, token status, last result, server URL   |
| `toggle_dictation` / `cancel_dictation`       | start/stop/cancel                                        |
| `dismiss_indicator`                           | pill close button: hide the pill only                    |
| `save_settings`                               | validate + persist preferences, re-register the shortcut |
| `pause_shortcut` / `resume_shortcut`          | while recording a new shortcut                           |
| `set_access_token`                            | the UI hands the current Supabase access token to Rust   |
| `secure_get` / `secure_set` / `secure_remove` | Credential Manager storage for the Supabase session      |

**Settings** (`%APPDATA%/…/settings.json`, non-secret): shortcut, mode, style, language, `customized` (whether the user has picked their own preferences; until then admin defaults apply), and the pill position. The server URL is **not** a setting: it's compiled in from `VOICE_SERVER_URL`, and debug builds may override it at runtime.

**Shortcut behaviour:** a press shorter than 450 ms toggles; a longer hold is push-to-talk, and releasing stops.

## 5. API server (`apps/server`)

Fastify 5 on Node.js, TypeScript, ES modules.

```
apps/server/
├─ src/
│  ├─ server.ts            process entry: env → Supabase → buildApp → listen; graceful shutdown
│  ├─ app.ts               composition root: plugins, services, modules under /v1
│  ├─ config/env.ts        validated environment (errors name variables, never values)
│  ├─ lib/
│  │  ├─ errors.ts         AppError (status, code, optional client-safe detail)
│  │  ├─ static-token.ts   dev-only shared token, constant-time compare, bearer parsing
│  │  └─ supabase.ts       service-role client + reachability check
│  ├─ plugins/             registered once for every route
│  │  ├─ errors.ts         {error: code[, detail]} responses; 5xx logged, never leaked
│  │  ├─ security.ts       global rate limit (per IP per minute)
│  │  ├─ cors.ts           exact-origin allow list
│  │  ├─ auth.ts           request.user / request.quota slots
│  │  └─ websocket.ts      @fastify/websocket
│  ├─ middleware/          preValidation hooks (run before body parsing and WS upgrade)
│  │  ├─ require-user.ts   verify token → load/create profile → refuse disabled
│  │  ├─ require-role.ts   role check (admin routes)
│  │  └─ require-quota.ts  one active dictation + daily minutes left
│  ├─ modules/             feature folders: routes → service → repository/client
│  │  ├─ health/           /v1/health (liveness) and /ready (Supabase reachable)
│  │  ├─ auth/             Supabase JWT verifier (JWKS ES256/RS256; HS256 via /user)
│  │  ├─ users/            profiles repository + 30 s cache
│  │  ├─ usage/            usage events, today's usage, daily series
│  │  ├─ me/               /v1/me, /v1/me/usage (own data only)
│  │  ├─ config/           app_config: limits, languages, styles, defaults (+ admin routes)
│  │  ├─ providers/        provider_settings: STT/LLM choice, encrypted keys, test calls
│  │  │   ├─ provider.catalog.ts  fixed provider list, base URLs, model hints, validators
│  │  │   ├─ key-cipher.ts        AES-256-GCM encrypt/decrypt bound to provider id
│  │  │   ├─ safe-url.ts          custom base URL checks + DNS private-range guard
│  │  │   └─ providers.service.ts DB → env resolution, admin view/update/test
│  │  ├─ enhance/          prompts + OpenAI-compatible adapter (Groq env adapter wraps it)
│  │  ├─ stt/              dictation route, session state machine, Deepgram client,
│  │  │                    transcript assembler, start policy, active-session tracker
│  │  └─ admin/            users list/detail/update, usage summary, user stats
│  └─ types/fastify.d.ts   request decorations
├─ test/                   mirrors src/ (Vitest; in-memory fakes in test/helpers)
└─ scripts/                smoke.ts (real providers), make-sample.ps1
```

**Layering rules**

- Routes validate input with JSON schemas and call services; services never touch request/reply.
- Repositories are the only code that talks to Supabase, behind interfaces, so tests use in-memory fakes.
- Provider clients (Deepgram, LLM) sit behind factory types, so tests use fakes and no real calls are made.
- Response schemas act as allow-lists: fields not in the schema, such as key ciphertext, can never be sent.

**Caching:** profiles, app config and provider settings are cached for 30 s and cleared on admin save. Changes reach dictation within 30 s; a running dictation is never changed mid-way.

## 6. Admin dashboard (`apps/dashboard`)

**Where it lives:** `https://<site>/admin/dashboard`, on the same site as the landing page (Vite `base: '/admin/'`, router `basename: '/admin'`). `/admin` redirects to `/admin/dashboard`; every page asks for an admin sign-in first. The landing page has no links to it, and `/admin` sends `noindex`. Real protection is server-side: every `/v1/admin/*` call checks the admin role.

| URL                                | Page               |
| ---------------------------------- | ------------------ |
| `/admin/dashboard`                 | Overview           |
| `/admin/users`, `/admin/users/:id` | Users, user detail |
| `/admin/configuration`             | Configuration      |
| `/admin/providers`                 | AI Providers       |
| `/admin/profile`                   | Profile            |

A static React single-page app. It talks only to the Voice API (with the admin's Supabase token) and to Supabase Auth for sign-in.

```
apps/dashboard/src/
├─ main.tsx              router (react-router), providers (auth, toasts)
├─ auth/                 AuthProvider (session), SignIn (email → code), AdminGate (403 screen),
│                        SignOutDialog
├─ components/
│  ├─ Layout.tsx         sidebar (drawer on mobile) + fixed header + profile menu
│  ├─ StatTile.tsx, PageError.tsx
│  ├─ charts/            ChartFrame (chart/table toggle), ColumnChart, LineChart, SplitBar
│  └─ ui/                design system: Button, Field (Input, NumberInput, SecretInput,
│                        Checkbox, Switch, Segmented), Listbox (custom Select, searchable
│                        Select, Combobox), Card/Section, Badge, Callout, Dialog/ConfirmDialog,
│                        Toast (top-right), Dropdown, Skeleton, EmptyState, Spinner, Icons
├─ lib/                  api client, config/provider form helpers, chart scales, validation,
│                        toast reducer, listbox keyboard logic, formatting (all unit-tested)
└─ pages/                Overview, Users, UserDetail, Configuration, Providers, Profile, NotFound
```

| Page              | What admins do there                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**      | KPI tiles; charts of minutes, dictations, active users, signups, plan split and error rate over 7/14/30/90 days, each with hover details and a table view |
| **Users**         | Search, page through, open a user                                                                                                                         |
| **User detail**   | Change plan, enable/disable (with confirmation), see 30-day usage                                                                                         |
| **Configuration** | Separate blocks with their own Save: daily limits, languages, Enhanced mode and styles, new-user defaults                                                 |
| **AI Providers**  | Speech-to-text model and key; LLM on/off, provider, model, base URL (custom), key; Test connection; remove a saved key                                    |
| **Profile**       | The signed-in admin's details, sign out                                                                                                                   |

**Theme:** dark, indigo→violet accent. Tokens are defined once in `styles.css` (Tailwind 4 `@theme`) and used through utilities. The chart colours passed the dataviz palette validator against the chart surface.

## 7. Marketing website (`apps/landing`)

A static multi-page site. Every page is real HTML in the repo, which is best for SEO and speed, with small TypeScript modules for interaction.

```
apps/landing/
├─ index.html, download/, changelog/, privacy/, terms/, security/, 404.html
├─ partials/          shared header, footer, head tags, logo, pill, loader, JSON-LD pieces
├─ site.config.ts     SITE_URL, DOWNLOAD_URL, plan minutes, page list (single source)
├─ vite.config.ts     multi-page build + in-repo plugin: includes, {{TOKENS}}, sitemap/robots/llms.txt
├─ src/
│  ├─ build/          plugin logic (html.ts) + tests (page structure, JSON-LD, banned claims)
│  ├─ ui/             header shrink, mobile menu, tabs, scroll reveal, hero typing, download state
│  ├─ text/           robots.txt and llms.txt templates
│  └─ styles.css      Tailwind 4, same tokens as the dashboard
├─ public/            logo/favicon SVGs, PNG icons, og-image, web manifest, noscript.css
└─ brand/             HTML templates + render.sh to regenerate PNGs with local headless Edge
```

**SEO and generative-engine optimisation (GEO)**

- One `h1` per page and semantic landmarks.
- Unique title and description per page, canonical URLs, Open Graph and Twitter cards.
- JSON-LD: Organization, WebSite, SoftwareApplication, FAQPage and BreadcrumbList.
- `sitemap.xml`, plus `robots.txt` that allows search and AI crawlers.
- `llms.txt`, a concise factual summary for AI assistants.
- A "What is Voice?" definition and a visible FAQ that matches its JSON-LD.

**Copy rules:** only true claims. A test fails the build if banned claims appear, such as offline mode, macOS, testimonials or accuracy percentages.

**Not built yet** (plan 0006 phases 3–5): live mic demo, style playground, waitlist and public config endpoint.

## 8. Database (`supabase/`)

Run the migrations in name order (SQL Editor or `supabase db push`).

| Migration                                | Creates                                                                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261214000000_profiles_and_usage.sql`  | `profiles` (plan, disabled), `handle_new_user` trigger and backfill, `usage_events`, RLS select-own policies, `usage_audio_ms_since`, `usage_daily` |
| `20261214010000_admin_usage_summary.sql` | `admin_usage_daily` (totals per day across users)                                                                                                   |
| `20261215000000_api_role_grants.sql`     | explicit table grants: service_role read/write, authenticated read (RLS), anon none                                                                 |
| `20261215010000_app_config.sql`          | `app_config` single row: limits, languages, styles, defaults (service_role only)                                                                    |
| `20261215020000_provider_settings.sql`   | `provider_settings` single row: STT/LLM choice, encrypted keys; `admin_signups_daily`                                                               |

**Tables**

| Table               | Key columns                                                                                                                 | Who can access                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `profiles`          | `id` (= auth user), `email`, `plan` (`free`/`pro`), `disabled`, `created_at`                                                | Server: read/write. Users: read own row only (RLS). |
| `usage_events`      | `user_id`, `started_at`, `audio_ms`, `output_chars`, `mode`, `enhanced`, latencies, `outcome` (no text)                     | Server: read/insert. Users: read own (RLS).         |
| `app_config`        | `free_daily_minutes`, `pro_daily_minutes`, `languages[]`, `enhance_enabled`, `enhance_styles[]`, defaults, `updated_by`     | Server only.                                        |
| `provider_settings` | `stt_model`, `llm_enabled`, `llm_provider`, `llm_model`, `custom_base_url`, `provider_keys` (ciphertext JSON), `updated_by` | Server only.                                        |

All SQL functions are executable by `service_role` only and use `set search_path = ''`.

### Supabase setup

1. Run the migrations.
2. **Authentication → Email Templates:** in both **Confirm signup** and **Magic Link**, send the code instead of a link, for example `<p>Your Voice code: {{ .Token }}</p>`.
3. **Project Settings → API keys:** the server needs the URL and the **secret / service_role** key. The desktop and dashboard need the URL and the **publishable** key. Never swap them: with the publishable key the server gets `42501 permission denied`.
4. For production email volume, configure custom SMTP.

### Making an admin

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'
where email = '<admin email>';
```

The user must sign in again to get a token with the new role.

## 9. API reference

All routes are under `/v1`. Errors are `{"error": "<code>"}`, plus `detail` when the message is meant for the admin (for example validation). Auth is `Authorization: Bearer <Supabase access token>`.

| Method      | Path                             | Auth         | Purpose                                                                          |
| ----------- | -------------------------------- | ------------ | -------------------------------------------------------------------------------- |
| GET         | `/health`                        | none         | Liveness `{status, uptime, version}` (UptimeRobot)                               |
| GET         | `/health/ready`                  | none         | `ready` / 503 `not_ready` (Supabase reachable)                                   |
| GET (WS)    | `/stt/stream`                    | user + quota | Dictation WebSocket ([§10](#10-dictation-protocol-websocket))                    |
| GET         | `/me`                            | user         | Own profile, plan, today's usage and limit                                       |
| GET         | `/me/usage?days=1..90`           | user         | Own daily usage                                                                  |
| GET         | `/config`                        | user         | Enabled languages (with labels), Enhanced mode/styles, defaults, own daily limit |
| GET         | `/admin/users?page&limit&search` | admin        | Paged user list                                                                  |
| GET         | `/admin/users/stats?days`        | admin        | Totals, plan split, disabled, signups per day                                    |
| GET / PATCH | `/admin/users/:id`               | admin        | User detail; change `plan` / `disabled` (can't disable self)                     |
| GET         | `/admin/usage/summary?days`      | admin        | Today's totals + daily series                                                    |
| GET / PATCH | `/admin/config`                  | admin        | App config (allow-listed fields, validated)                                      |
| GET / PATCH | `/admin/providers`               | admin        | Provider settings; keys write-only (`last4` and source only)                     |
| POST        | `/admin/providers/test`          | admin, 5/min | One cheap real call to check a key/model                                         |

Common error codes: `unauthorized` (401), `forbidden` (403: not admin or disabled), `quota_exceeded` / `busy` / `rate_limited` (429), `invalid_config` (400 with `detail`), `encryption_unavailable` (409), `not_found`, `internal`.

## 10. Dictation protocol (WebSocket)

One socket per dictation: `wss://<api>/v1/stt/stream`, with the token in the `Authorization` header.

| Direction  | Message                                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| C→S text   | `{"type":"start","sampleRate":16000,"language":"en","enhance":null\|"natural"\|"professional"\|"casual"\|"email"}`     |
| C→S binary | linear16 mono PCM, little endian                                                                                       |
| C→S text   | `{"type":"stop"}` or `{"type":"cancel"}`                                                                               |
| S→C        | `{"type":"ready"}`, then repeated `{"type":"partial","text","stable","interim"}`                                       |
| S→C        | `{"type":"enhancing"}` (Enhanced mode)                                                                                 |
| S→C        | `{"type":"final","text","raw","enhanced","warning"?}`                                                                  |
| S→C        | `{"type":"error","code","message"}` with codes `bad_request`, `stt_unavailable`, `session_timeout`, `internal`, `busy` |

`stable` text never changes once sent, which is what allows safe live typing. Sessions end at `MAX_SESSION_SECONDS` or when the user's remaining daily minutes run out, whichever comes first (minimum 1 s).

## 11. Packages and libraries

Versions are pinned exactly. New dependencies need a stated reason (company rule).

### Root (shared dev tools)

| Package                                                    | Used for                                      |
| ---------------------------------------------------------- | --------------------------------------------- |
| `typescript`                                               | Type checking across all workspaces           |
| `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks` | Linting TS/TSX, React hook rules              |
| `prettier`                                                 | Formatting                                    |
| `vitest`                                                   | Unit and integration tests in every workspace |

### Server (`apps/server`)

| Package                          | Used for                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `fastify`                        | HTTP server, JSON-schema validation (Ajv), logging (pino)                                             |
| `fastify-plugin`                 | Non-encapsulated plugins (errors, security, auth, cors)                                               |
| `@fastify/websocket`             | Dictation WebSocket route                                                                             |
| `@fastify/rate-limit`            | Global per-IP limit, stricter per-route limits (provider test)                                        |
| `@fastify/cors`                  | Exact-origin CORS for dashboard and desktop webview                                                   |
| `@supabase/supabase-js`          | Service-role database access (repositories), RPC calls                                                |
| `jose`                           | Verifying Supabase JWTs against the project's JWKS                                                    |
| `ws`                             | WebSocket client to Deepgram                                                                          |
| `tsx` (dev)                      | Run TypeScript in development with watch mode                                                         |
| `@types/node`, `@types/ws` (dev) | Type definitions                                                                                      |
| Node built-ins                   | `node:crypto` (AES-256-GCM key encryption), `node:dns` (SSRF guard), `fetch` (LLM and provider tests) |

### Desktop UI (`apps/desktop`)

| Package                                                                  | Used for                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `@tauri-apps/api`                                                        | Calling Rust commands, listening to events, window dragging   |
| `@tauri-apps/cli` (dev)                                                  | `tauri build` / `tauri dev`                                   |
| `react`, `react-dom`                                                     | UI                                                            |
| `@supabase/supabase-js`                                                  | Email-code sign-in and session refresh (publishable key only) |
| `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` (dev) | Bundling and styling                                          |

### Desktop core (Rust, `src-tauri/Cargo.toml`)

| Crate                          | Used for                                                |
| ------------------------------ | ------------------------------------------------------- |
| `tauri` (`tray-icon`)          | App shell, windows, tray, IPC                           |
| `tauri-plugin-global-shortcut` | System-wide shortcut, press/release events              |
| `cpal`                         | Microphone capture (WASAPI on Windows)                  |
| `tokio`                        | Async runtime for streaming and timers                  |
| `tokio-tungstenite` (rustls)   | WebSocket client to the Voice server over TLS           |
| `futures-util`                 | Stream/sink helpers for the socket                      |
| `enigo`                        | Simulated Unicode keystrokes for typing (no clipboard)  |
| `keyring` (`v1`)               | Windows Credential Manager for the sign-in session      |
| `serde`, `serde_json`          | Settings and message (de)serialisation                  |
| `windows-sys`                  | Win32 calls: foreground window, show/hide without focus |

### Dashboard (`apps/dashboard`)

| Package                                                                  | Used for                                        |
| ------------------------------------------------------------------------ | ----------------------------------------------- |
| `react`, `react-dom`                                                     | UI                                              |
| `react-router`                                                           | Routes, page titles, URL state (`?days=`)       |
| `@supabase/supabase-js`                                                  | Admin sign-in (no account creation) and session |
| `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` (dev) | Bundling and styling                            |

Charts, icons, dialogs, toasts and dropdowns are written in-house (no UI or chart library).

### Landing (`apps/landing`)

| Package                            | Used for                                                 |
| ---------------------------------- | -------------------------------------------------------- |
| `vite`                             | Multi-page static build and the in-repo HTML plugin      |
| `tailwindcss`, `@tailwindcss/vite` | Styling with shared tokens                               |
| `typescript`, `vitest`             | Type checking and tests of the build plugin and UI logic |

### External services

| Service                                             | Role                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| Supabase                                            | Postgres, Auth (email OTP, JWT)                                            |
| Deepgram                                            | Streaming speech-to-text (`nova-3` default)                                |
| Groq / OpenAI / OpenRouter / Google Gemini / custom | Enhanced mode (OpenAI-compatible chat completions)                         |
| Render                                              | Hosting for API (web service) and dashboard/landing (static sites)         |
| UptimeRobot                                         | Pings `/v1/health` every 5 minutes so the free Render instance stays awake |

## 12. Security model

- **Secrets stay on the server.** Deepgram/LLM keys and the Supabase service key live only in server env, or encrypted in `provider_settings`. Clients only ever have the Supabase publishable key and the user's own token.
- **Authentication:** Supabase JWTs are verified on every request: signature via JWKS, issuer, audience `authenticated`. The role comes only from `app_metadata`, which users can't edit. A static dev token exists only when `ALLOW_STATIC_TOKEN=true`, and startup refuses it in production.
- **Authorization:**
  - Every user route is scoped to the token's subject, never to an ID from the request.
  - Admin routes check the role before validation.
  - Disabled users are refused everywhere.
  - Admins can't disable themselves.
- **Database:** RLS is on for every table. Users can only read their own rows; all writes go through the server. Grants are explicit, and functions run as service_role only.
- **Cost control:**
  - Daily per-plan quota and one concurrent dictation per user, both checked before any provider call.
  - Session length capped.
  - Global rate limit, plus 5/min on provider tests.
- **Provider keys:**
  - AES-256-GCM with `PROVIDER_KEYS_SECRET`; the provider id is bound into the encryption so keys can't be swapped between providers.
  - Write-only (responses show only the last 4 characters); never logged.
  - A key that can't be decrypted falls back to the env key.
- **Custom LLM URL (SSRF guard):**
  - Must be https with a public hostname: no IP literals, internal names, credentials or non-standard ports.
  - DNS is checked against private ranges at save, at test and before every request.
  - Redirects are refused.
- **Privacy:** transcripts are never stored or logged; provider error bodies are never relayed (they could echo content); logs carry IDs only.
- **Clients:**
  - The desktop session is stored in Credential Manager, not files.
  - The dashboard and landing are static, with security headers set in `render.yaml`.
  - The landing has a strict CSP with no third-party scripts.
- **Process:**
  - gitleaks secret scan (false positives recorded in `.gitleaksignore`).
  - No auto-running scripts or CI hooks without approval.
  - High-risk changes (auth, secrets, paid APIs) need two approvals including security.

## 13. Configuration

Never commit env files; only the variable **names** appear here.

### Environment variables

**Server (`apps/server/.env`, Render env)**

| Variable                                   | Required | Default              | Notes                                                           |
| ------------------------------------------ | -------- | -------------------- | --------------------------------------------------------------- |
| `SUPABASE_URL`                             | yes      |                      | `https://<ref>.supabase.co`                                     |
| `SUPABASE_SERVICE_ROLE_KEY`                | yes      |                      | secret/service_role key, server only                            |
| `DEEPGRAM_API_KEY`                         | yes      |                      | env fallback STT key                                            |
| `DEEPGRAM_MODEL`                           | no       | `nova-3`             |                                                                 |
| `GROQ_API_KEY`                             | no       |                      | env fallback LLM key; empty = no env Enhanced mode              |
| `GROQ_MODEL`                               | no       | `openai/gpt-oss-20b` |                                                                 |
| `PROVIDER_KEYS_SECRET`                     | no       |                      | 32 random bytes, base64; enables saving keys from the dashboard |
| `FREE_DAILY_MINUTES` / `PRO_DAILY_MINUTES` | no       | `30` / `600`         | fallback limits if `app_config` is unreadable                   |
| `CORS_ORIGINS`                             | no       | Tauri + local Vite   | comma list of exact origins                                     |
| `HOST` / `PORT`                            | no       | `127.0.0.1` / `3000` | `0.0.0.0` on Render                                             |
| `TRUST_PROXY`                              | no       | `false`              | `true` behind Render's proxy                                    |
| `RATE_LIMIT_MAX`                           | no       | `60`                 | per IP per minute                                               |
| `MAX_SESSION_SECONDS`                      | no       | `300`                | per dictation                                                   |
| `LOG_LEVEL`                                | no       | `info`               |                                                                 |
| `NODE_ENV`                                 | no       | `development`        | `production` on Render                                          |
| `ALLOW_STATIC_TOKEN` / `APP_API_TOKEN`     | dev only |                      | refused in production                                           |

Generate `PROVIDER_KEYS_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**Desktop**

| Variable                                             | Where                     | Notes                                                              |
| ---------------------------------------------------- | ------------------------- | ------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | `apps/desktop/.env.local` | sign-in                                                            |
| `VOICE_SERVER_URL`                                   | build environment         | compiled into release builds; debug builds also read it at runtime |
| `VOICE_API_TOKEN`                                    | dev only                  | use with the server's static dev token                             |

**Dashboard:** `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (`apps/dashboard/.env.local` or Render).

**Landing:** `SITE_URL` (canonical/OG/sitemap; the placeholder default must be replaced) and `DOWNLOAD_URL` (empty means "coming soon").

### Admin-managed settings (dashboard)

| Where         | Settings                                                                             | Applies                 |
| ------------- | ------------------------------------------------------------------------------------ | ----------------------- |
| Configuration | free/pro daily minutes, enabled languages, Enhanced mode + styles, new-user defaults | within 30 s             |
| AI Providers  | STT model and key; LLM on/off, provider, model, custom base URL, keys                | next dictation (≤ 30 s) |

## 14. Local development

See the README for the quick start. Details:

- **Run order:** server, desktop (Vite, then `cargo run` in `src-tauri`), dashboard, landing.
- **Ports:**

  | Port         | Part                           |
  | ------------ | ------------------------------ |
  | 3000         | API                            |
  | 1420         | desktop UI                     |
  | 5173         | dashboard (`/admin/dashboard`) |
  | Vite default | landing                        |

- **npm on Windows:** if PowerShell blocks `npm.ps1`, use `npm.cmd` / `npx.cmd`.
- **Rust:** run cargo with `%USERPROFILE%\.cargo\bin` on `PATH`. The Tauri CLI's native module may be blocked by Windows Application Control on some machines, so the README uses Vite + cargo directly.
- **Smoke test with real providers** (paid calls): `apps/server/scripts/make-sample.ps1`, then `npx tsx --env-file=.env scripts/smoke.ts sample.wav natural`.
- **Troubleshooting:**

  | Symptom                                                 | Cause / fix                                                                        |
  | ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
  | `/v1/health/ready` is 503 and requests 500 with `42501` | Wrong Supabase key on the server (publishable instead of secret) or missing grants |
  | Email contains a link, not a code                       | Update both email templates (§8)                                                   |
  | Pill or dictation says "Sign in to Voice first."        | The desktop has no session; sign in again                                          |
  | 429 `busy`                                              | Another dictation for this user is still open                                      |
  | Saving provider keys gives 409                          | Set `PROVIDER_KEYS_SECRET` and restart the server                                  |

## 15. Testing and quality

| Area         | Command                                                          | What's covered                                                                                                                                |
| ------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Server       | `npm test -w apps/server`                                        | env validation, auth/roles, quotas, WebSocket session, config + provider validation, key encryption, SSRF guard, no secrets in responses/logs |
| Desktop UI   | `npm test -w apps/desktop`                                       | auth helpers, prefs fallback, formatting, shortcut, waveform                                                                                  |
| Desktop core | `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt --check` | state machine, settings, secure store chunking, stream errors                                                                                 |
| Dashboard    | `npm test -w apps/dashboard`                                     | form diff/validation, providers helpers, chart scales, toast reducer, listbox keyboard logic                                                  |
| Landing      | `npm test -w apps/landing`                                       | build plugin, every page's structure/SEO/JSON-LD, banned claims, UI logic                                                                     |
| All          | `npm run lint`, `npm run typecheck`, `npm run format:check`      |                                                                                                                                               |
| Secrets      | `gitleaks detect --source . --redact`                            | history scan                                                                                                                                  |

Tests use synthetic data only. External services are faked in tests; nothing calls a real provider.

## 16. Deployment

Render Blueprint `render.yaml`. All services have auto-deploy off; deploys are a human action.

| Service        | Type             | Notes                                                                                                                                                          |
| -------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `voice-server` | Node web service | health check `/v1/health`; secrets `sync: false`                                                                                                               |
| `voice-web`    | static site      | `npm run build:web`: landing at `/`, dashboard at `/admin` (SPA rewrite). Strict CSP on landing pages, separate CSP + `noindex` + `no-store` on `/admin`, HSTS |

Step by step, including the UptimeRobot keep-alive and Supabase steps: [deploy.md](deploy.md). After the first deploy:

- run all migrations;
- set `PROVIDER_KEYS_SECRET`;
- set `CORS_ORIGINS` to the website origin (it serves the dashboard at `/admin`);
- build the desktop with `VOICE_SERVER_URL` set to the API URL.

## 17. Conventions

- **Branches:** one purpose per branch (`feat/…`, `fix/…`, `chore/…`, `docs/…`). Never commit to `main`, never force-push. Merges are done by humans through PRs.
- **Commits:** Conventional Commits (`feat(server): …`).
- **Plans:** any change over about 50 lines or touching auth, secrets, payments, tenant data or infrastructure gets a plan in `docs/plans/` first.
- **Code:**
  - Validate on the server.
  - Use parameterised queries through the Supabase client or RPC.
  - Return generic errors to clients.
  - Logs carry IDs only.
  - Pin dependency versions.
  - Add new env variable names to docs, never values.
- **Tests** mirror the source layout and cover failure cases and permission checks.

## 18. Known limitations and roadmap

**Current limitations**

- Windows only; an internet connection is needed.
- No signed installer yet; the download page says "coming soon".
- A new STT vendor needs one adapter file; LLM vendors with an OpenAI-compatible API don't.
- Landing: placeholder `SITE_URL`; legal pages are drafts awaiting review; plan minutes are hard-coded until a public config endpoint exists.
- Dashboard JS bundle is about 620 kB, so code splitting is a possible improvement.

**Next** (see `docs/plans/0006-landing-page-master-plan.md`)

- Public config endpoint, live web demo and style playground with cost caps, waitlist.
- Code-signed Windows installer and update channel.
- Pro billing.
- MFA or a second approver for admin actions on provider keys.
- macOS support.

## 19. Glossary

| Term                      | Meaning                                                                          |
| ------------------------- | -------------------------------------------------------------------------------- |
| **STT**                   | Speech-to-text                                                                   |
| **LLM**                   | Large language model (Enhanced mode)                                             |
| **Stable / interim text** | Locked words that won't change, versus the current guess that may still change   |
| **RLS**                   | Postgres row-level security                                                      |
| **JWKS**                  | Public keys used to verify Supabase JWTs                                         |
| **SSRF**                  | Server-side request forgery; tricking the server into calling internal addresses |
| **AAD**                   | Additional authenticated data in AES-GCM (binds a key to its provider)           |
| **GEO**                   | Generative-engine optimisation; making content easy for AI assistants to cite    |
