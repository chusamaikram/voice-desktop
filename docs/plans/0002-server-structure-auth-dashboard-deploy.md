# Plan 0002: Scalable server structure, Supabase auth, admin dashboard, Render deploy

Status: **approved 2026-12-14**. Decisions: email OTP sign-in; admin dashboard as a separate web app; Render free tier + UptimeRobot pinging `/v1/health` for now, Starter plan once there are real users.

## Goals

1. Restructure the server into a standard, scalable Fastify layout (plugins, middleware hooks, feature modules, services) with **no behaviour change**.
2. Replace the shared `APP_API_TOKEN` with per-user Supabase sign-in.
3. Record usage per user (no transcript text) and enforce per-user limits, so cost is capped.
4. Admin dashboard to manage users and see usage.
5. Deploy the server on Render with health checks.

## Delivery: one branch and one PR per phase

| Phase | Branch                      | Ships                                                                                 |
| ----- | --------------------------- | ------------------------------------------------------------------------------------- |
| 1     | `refactor/server-structure` | New folder layout, `/v1/health` + `/v1/health/ready`, same behaviour, all tests green |
| 2     | `feat/supabase-auth`        | DB schema + RLS, JWT verification, desktop sign-in, usage logging, per-user limits    |
| 3     | `feat/admin-dashboard`      | `apps/dashboard` web app + `/v1/admin/*` API                                          |
| 4     | `chore/render-deploy`       | `render.yaml`, production build/start, deploy docs                                    |

Each PR goes through `/pre-pr-check`; phases 2–4 also through `/security-review`. Humans merge and deploy.

## Phase 1: Server folder structure

Fastify's equivalent of Express middleware is **hooks** (`onRequest`, `preValidation`, `preHandler`), so the `middleware/` folder holds hook functions.

```
apps/server/src/
  app.ts                 # buildApp(): registers plugins, then modules; nothing else
  server.ts              # process entry: listen, graceful shutdown
  config/
    env.ts               # validated env (names only in errors)
  plugins/               # cross-cutting, registered once (fastify-plugin)
    security.ts          # CORS allow-list, body limits, global IP rate limit
    errors.ts            # error + 404 handlers, generic client messages
    supabase.ts          # decorates app.supabase (server-only service client)   [phase 2]
    auth.ts              # verifies Supabase JWT, decorates request.user          [phase 2]
  middleware/            # route-level hooks
    require-user.ts      # 401 unless a valid user                               [phase 2]
    require-role.ts      # 403 unless role (from app_metadata) matches           [phase 2/3]
    user-rate-limit.ts   # per-user limits / daily minute quota                  [phase 2]
  modules/               # one folder per feature: routes -> service -> clients
    health/   health.routes.ts  health.service.ts
    stt/      stt.routes.ts  stt.session.ts  stt.schemas.ts
              deepgram.client.ts  transcript-assembler.ts
    enhance/  enhance.service.ts  prompts.ts
              providers/groq.ts  providers/gemini.ts                          [gemini: later]
    me/       me.routes.ts  me.service.ts  me.schemas.ts                      [phase 2]
    usage/    usage.service.ts  usage.repository.ts                            [phase 2]
    admin/    admin.routes.ts  admin.service.ts  admin.schemas.ts             [phase 3]
  lib/
    errors.ts            # AppError, NotFound, Forbidden… mapped by plugins/errors
    constants.ts
  types/
    fastify.d.ts         # declaration merging: request.user, app.supabase
test/                    # mirrors src/modules; shared fakes in test/helpers/
```

Rules: routes only parse/validate and call a service; services hold logic and never touch `request`/`reply`; providers (Deepgram, Groq, Supabase) live behind small interfaces so tests use fakes. Validation uses Fastify's **built-in JSON-schema** (Ajv already ships with Fastify), so no new validation library.

### Health routes (also used to keep the server awake)

- `GET /v1/health`: liveness. No auth, no dependency calls, ~1 ms. Returns `{status:"ok", uptime, version}`. Used by Render's health check and an uptime pinger.
- `GET /v1/health/ready`: readiness. Checks config, and in phase 2 that Supabase is reachable (result cached 30 s so pings cost nothing). `503` when not ready. No internal details in the body.
- Excluded from the global rate limit (cheap); never logs per-request lines at info level.

**Keeping it awake:** Render's free tier sleeps after 15 min without inbound traffic, and the first dictation after that waits ~30–60 s. A route can't wake itself. Options: (a) an external uptime monitor (e.g. UptimeRobot, free) calling `/v1/health` every 5–10 min; (b) Render Starter instance, which never sleeps. **Recommended: (b) for real users, since "super fast" rules out cold starts; (a) is fine while testing.** Setting either up is a human action. I won't add a GitHub Actions cron (ZAPTA §1: no automated workflows without approval).

## Phase 2: Supabase auth and usage

### Sign-in (desktop)

- **Recommended: email one-time code (OTP).** User types email, gets a 6-digit code, types it in Voice. No browser redirect or deep-link handler needed. Google sign-in can come later (needs `tauri-plugin-deep-link`).
- The React UI uses `supabase-js` with the **publishable (anon) key**, which Supabase designs to be public. Data is protected by RLS, and the service-role key never leaves the server.
- The session is stored in **Windows Credential Manager** through a custom storage adapter → Tauri command → Rust `keyring` crate, not in plain WebView storage.
- Rust gets the current access token from the UI when a dictation starts and sends it as `Authorization: Bearer` on the WebSocket upgrade, as today.

### Server verification

- `plugins/auth.ts` verifies the Supabase JWT **locally** against the project's JWKS (asymmetric signing keys): signature, `exp`, `aud=authenticated`, issuer. No network round trip per dictation; keys cached.
- WebSocket: verified in `preValidation` **before** the upgrade (as now). Expired or invalid → 401.
- Roles come only from `app_metadata.role`, which users can't edit. Never from `user_metadata`.
- Transition: `APP_API_TOKEN` stays accepted only when `ALLOW_STATIC_TOKEN=true` (dev). Off in production.

### Database (Supabase Postgres), SQL migrations in `supabase/migrations/`

- `profiles`: `id uuid PK → auth.users`, `email`, `plan` (`free|pro`), `disabled bool`, `created_at`. Row created by trigger on sign-up.
- `usage_events`: `id`, `user_id → profiles`, `started_at`, `audio_ms`, `output_chars`, `mode`, `enhanced`, `stt_latency_ms`, `enhance_latency_ms`, `outcome`. **No transcript text, ever.**
- RLS on both: users `select` only rows where `user_id = auth.uid()`; no client inserts/updates; the server writes with the service role. Admin reads go through the server API, not RLS bypass in the browser.
- Applying migrations to your Supabase project is a human step (I'll document the command).

### Limits (cost control, ZAPTA §3)

- Per-user concurrent sessions: 1. Per-user daily audio-minute quota by plan (e.g. free 30 min/day, configurable via env). Checked before the upgrade; `429` with a generic message.
- Existing per-IP rate limit stays.

### New user-facing API

- `GET /v1/me`: own profile and plan.
- `GET /v1/me/usage?from&to`: own usage totals. Always scoped by the token's `sub`, **never** by an id in the URL.

## Phase 3: Admin dashboard

- **Recommended: separate web app `apps/dashboard`** (React + Vite + Tailwind, same stack as desktop), deployed as a Render static site. Sign-in with Supabase; only users with `app_metadata.role = 'admin'` get past the server's `require-role` hook.
- Pages: Overview (active users, minutes today/7d, error rate), Users (search, plan, disable/enable), User detail (usage over time), Settings (default quotas).
- API `/v1/admin/*`: `GET users` (paginated, validated `limit ≤ 100`), `GET users/:id`, `PATCH users/:id` (`plan`, `disabled` only, allow-listed fields), `GET usage/summary`. Every route: `require-user` + `require-role('admin')`. Admin actions are logged (who, what, when; no personal data in logs beyond user id).
- CORS allows only the dashboard origin.

## Phase 4: Render deploy

- `render.yaml` blueprint: web service `voice-server` (Node, `npm ci && npm run build -w apps/server`, `npm run start -w apps/server`), health check path `/v1/health`, `HOST=0.0.0.0`, `TRUST_PROXY=true`, secrets as `sync: false` (values entered in the Render dashboard by you, never in the repo). Static site `voice-dashboard`.
- Region: latency matters most. Default **Virginia (us-east)**, close to Deepgram's main API. Worth measuring Frankfurt as well; I'll add a latency smoke command.
- Desktop production server URL is set in settings (`wss://…onrender.com`).
- Deploying, creating Render services and entering secrets are human actions.

## New dependencies (exact versions verified and pinned at implementation time)

| Package                 | Where                         | Why                                                               | Why existing deps can't                                                                |
| ----------------------- | ----------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `@supabase/supabase-js` | server, desktop UI, dashboard | Auth (OTP, sessions, refresh), DB access                          | Nothing in repo talks to Supabase                                                      |
| `jose`                  | server                        | Local JWKS JWT verification (fast, no per-request network)        | Node `crypto` has no JWKS/JWT handling. Dropped if supabase-js `getClaims()` covers it |
| `fastify-plugin`        | server                        | Register plugins without encapsulation (standard Fastify pattern) | Already a transitive dep of Fastify plugins, made explicit                             |
| `@fastify/cors`         | server                        | Dashboard calls the API from a browser                            | Fastify has no CORS built in                                                           |
| `keyring` (Rust)        | desktop                       | Store the session in Windows Credential Manager                   | No secure OS storage in current deps                                                   |
| `react-router`          | dashboard                     | Page routing                                                      | Desktop has one screen and no router                                                   |

## Risks

- **Token leakage**: access tokens live ~1 h; refresh token only in Credential Manager; tokens never logged (logger already redacts `authorization`).
- **Privilege escalation**: roles only from `app_metadata`; admin PATCH allow-lists fields; tests prove a normal user gets 403.
- **Data exposure between users**: all `me` queries use the token's `sub`; RLS as a second wall; tests prove user A can't read user B.
- **Cost abuse**: quotas + concurrency limit before any Deepgram/Groq call.
- **Refactor regressions** (phase 1): pure moves first, behaviour tests unchanged and must stay green.
- **Cold starts** on free tier (see Health).

## Tests per phase

- Phase 1: all 31 existing server tests pass unchanged; new health/ready tests (ok, 503 path, not rate-limited).
- Phase 2: auth plugin (missing, malformed, bad signature, expired, wrong audience, disabled user → 401/403 **before** upgrade); quota/concurrency → 429; `me` scoping (A can't see B); usage recorded without text; static token rejected when flag off.
- Phase 3: non-admin → 403 on every admin route; pagination/field validation; allow-listed PATCH; dashboard helper unit tests.
- Phase 4: production build boots with prod env; smoke test against the deployed URL (run by you).

## Decisions

1. Sign-in: email OTP.
2. Dashboard: separate web app (`apps/dashboard`).
3. Render: free tier + UptimeRobot now; Starter plan when there are real users.
