# Server structure, Supabase auth, admin dashboard, Render deploy (plan 0002)

> Draft. The repo has no `.github/PULL_REQUEST_TEMPLATE.md`, so this uses the standard ZAPTA sections. Not committed; paste into the PR(s).

- [x] **AI-assisted** (Claude Code). Every change was reviewed and run locally by the developer before merge.

## What and why

Implements approved plan `docs/plans/0002-server-structure-auth-dashboard-deploy.md`. Stacked branches, one phase each. Open the PRs in this order, each based on the previous branch:

| #   | Branch                      | Commits                                                                                                             |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | `refactor/server-structure` | `718384f` modular layout (plugins, middleware, modules), `/v1/health`, `/v1/health/ready`                           |
| 2   | `feat/supabase-auth`        | `3487772` server auth, usage, quotas, migrations · `0db48e3` desktop email-code sign-in, Credential Manager session |
| 3   | `feat/admin-dashboard`      | `a197149` admin API · `6f4e76a` `apps/dashboard` web app                                                            |
| 4   | `chore/render-deploy`       | `9dd39eb` `render.yaml`, `docs/deploy.md` (UptimeRobot keep-alive)                                                  |

## Inputs, auth, secrets, external calls, dependencies

**Inputs (all validated server-side):**

- WS `/v1/stt/stream`: start message (`parseStart`), binary audio (64 KB frame cap).
- `GET /v1/me/usage?days` (1–90).
- `GET /v1/admin/users?page&limit&search` (limit ≤ 100, search ≤ 100 chars, LIKE wildcards escaped), `:id` (UUID pattern), `PATCH` body (allow-list: `plan` ∈ free|pro, `disabled` boolean), `/v1/admin/usage/summary?days` (1–90).
- Unknown query/body fields are stripped.

**Auth checks:**

- `require-user`: Supabase JWT verified locally against JWKS (ES256/RS256, issuer, audience `authenticated`, expiry, UUID subject). Legacy HS256 is checked via Supabase Auth `/user`. 401 invalid, 403 disabled.
- `require-role('admin')`: role from `app_metadata` only. Runs in preValidation, so non-admins get 403 before input parsing.
- `require-quota`: 429 `busy` / `quota_exceeded` before any Deepgram/Groq call.
- `/v1/me*` is scoped by the token's `sub` only, never by URL or body ids.
- Dev static token only with `ALLOW_STATIC_TOKEN=true`; the server refuses to start with it in production.
- RLS on `profiles` and `usage_events` (users read only their own rows; no client writes). The summary SQL functions are executable by `service_role` only.

**Secrets (names only):**

- Server: `SUPABASE_SERVICE_ROLE_KEY`, `DEEPGRAM_API_KEY`, `GROQ_API_KEY`, `APP_API_TOKEN` (dev only).
- Public client values: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL`.
- The desktop session is stored in Windows Credential Manager. `render.yaml` uses `sync: false` for every secret.

**External calls:**

- Supabase Postgres (service role, server only), Supabase JWKS + Auth `/user` (server).
- Supabase Auth OTP (desktop and dashboard, publishable key).
- Deepgram and Groq, unchanged and server only.

**New dependencies (exact pins):**

- `@supabase/supabase-js@2.120.0` (server, desktop, dashboard): auth and DB.
- `jose@6.3.1` (server): local JWKS verification.
- `@fastify/cors@11.4.3` (server): browser dashboard.
- `fastify-plugin@6.0.1` (server): already transitive, made explicit.
- `react-router@8.5.4` (dashboard): routing.
- Rust `keyring =4.2.0` (`v1` feature): Credential Manager.

No `.vscode`, CI, git hooks, lifecycle scripts, Dockerfiles or `.gitignore` changes. Root `package.json` adds the `apps/dashboard` workspace and a `dev:dashboard` script. `eslint.config.js` extends react-hooks rules to the dashboard.

## Evidence (run 2026-12-14)

- Server vitest: **76 passed**. Desktop vitest: **19 passed**. Dashboard vitest: **5 passed**. Rust `cargo test`: **33 passed**.
- `eslint .`: 0 problems. `tsc` (all workspaces): 0 errors. Prettier: clean. `cargo fmt --check`: clean. `cargo clippy --all-targets -D warnings`: clean.
- Builds: server `tsc`, dashboard `vite build`, desktop `vite build` + `cargo build`.
- Booted the built server with placeholder env: `/v1/health` 200, `/ready` 503 (unreachable Supabase), `/v1/me` 401, production + static token refused at startup.
- `secure_probe` example against the real Windows Credential Manager: MATCH=true, GONE=true.
- Malware checks: no fonts, no payload markers, no auto-run launchers.
- **gitleaks: NOT RUN (not installed). Must run before merge.**

## Not verified yet

- End-to-end against a real Supabase project (migrations applied, OTP email, sign-in → dictation → usage row → dashboard).
- `render.yaml` field names: render.com docs were unreachable from the dev machine. Verify against the Blueprint spec when applying.
- Dashboard UI not viewed in a browser with real data.

## Risk

**HIGH-RISK** (auth, personal data, infrastructure): needs two approvals including a security-qualified reviewer, plus `/security-review`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
