# Voice desktop

Hold or tap a global shortcut, speak, and the text is pasted into whatever app has focus.
Windows-first MVP: Tauri 2 (Rust + React) desktop app, Fastify server, Deepgram speech-to-text,
optional Groq clean-up.

```
desktop (Rust: mic, shortcut, paste)  --WSS-->  server (Fastify)  -->  Deepgram (STT)
                                                                   -->  Groq (Enhanced mode)
```

Provider keys live **only** in the server's environment. The desktop app holds just a server URL
and an app token. See `docs/decisions/0001-audio-via-server-proxy.md`.

## Prerequisites

- Node 26 + npm, Rust stable (MSVC), VS 2022 Build Tools (C++), WebView2.
- Deepgram API key; Groq API key (optional, enables Enhanced mode).

## 1. Server

Create `apps/server/.env` (never commit it) with these variables:

| Variable                    | Required | Default              | Notes                                                                                                                                                                                                                                                                                          |
| --------------------------- | -------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`              | yes      |                      | `https://<ref>.supabase.co`                                                                                                                                                                                                                                                                    |
| `SUPABASE_SERVICE_ROLE_KEY` | yes      |                      | Server only. Never in desktop/dashboard                                                                                                                                                                                                                                                        |
| `ALLOW_STATIC_TOKEN`        | no       | `false`              | Dev only; refused in production                                                                                                                                                                                                                                                                |
| `APP_API_TOKEN`             | if above |                      | Dev token, 24+ chars                                                                                                                                                                                                                                                                           |
| `FREE_DAILY_MINUTES`        | no       | `30`                 | Fallback free quota if `app_config` is unreadable (admins set it in the dashboard)                                                                                                                                                                                                             |
| `PRO_DAILY_MINUTES`         | no       | `600`                | Fallback pro quota, same as above                                                                                                                                                                                                                                                              |
| `PROVIDER_KEYS_SECRET`      | no       | —                    | 32 random bytes, base64. Lets admins save provider API keys (encrypted) in dashboard **AI Providers**. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Never commit it; changing it makes saved keys unreadable (env keys are used until re-entered). |
| `CORS_ORIGINS`              | no       | Tauri webview + Vite | Comma list of exact origins                                                                                                                                                                                                                                                                    |
| `DEEPGRAM_API_KEY`          | yes      |                      |                                                                                                                                                                                                                                                                                                |
| `DEEPGRAM_MODEL`            | no       | `nova-3`             |                                                                                                                                                                                                                                                                                                |
| `GROQ_API_KEY`              | no       |                      | Empty = Enhanced mode disabled                                                                                                                                                                                                                                                                 |
| `GROQ_MODEL`                | no       | `openai/gpt-oss-20b` |                                                                                                                                                                                                                                                                                                |
| `HOST`                      | no       | `127.0.0.1`          | `0.0.0.0` on Render                                                                                                                                                                                                                                                                            |
| `PORT`                      | no       | `3000`               |                                                                                                                                                                                                                                                                                                |
| `TRUST_PROXY`               | no       | `false`              | `true` on Render (real client IPs)                                                                                                                                                                                                                                                             |
| `RATE_LIMIT_MAX`            | no       | `60`                 | Per IP per minute                                                                                                                                                                                                                                                                              |
| `MAX_SESSION_SECONDS`       | no       | `300`                | Hard cap per dictation                                                                                                                                                                                                                                                                         |
| `LOG_LEVEL`                 | no       | `info`               | Transcript text is never logged                                                                                                                                                                                                                                                                |

### Supabase setup (once)

1. **Database:** run `supabase/migrations/20261214000000_profiles_and_usage.sql` in the Supabase SQL editor (or `supabase db push`). It creates `profiles` and `usage_events` with row-level security.
2. **Email codes:** Authentication → Email Templates. In both **Magic Link** and **Confirm signup**, replace the link with the code, e.g. `<p>Your Voice code: {{ .Token }}</p>`. Otherwise users get a link instead of a code.
3. **Keys:** Project Settings → API. The server needs the URL and the service role key (`apps/server/.env`). The desktop needs the URL and the publishable/anon key in `apps/desktop/.env.local`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
4. **Admins** (for the dashboard): see the SQL comment at the end of the migration. Users must sign in again afterwards.

For local development without Supabase sign-in, set `ALLOW_STATIC_TOKEN=true` + `APP_API_TOKEN` on the server and the same value as `VOICE_API_TOKEN` for the desktop. Generate a token in PowerShell:

```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})
```

Run it:

```powershell
npm run dev:server
```

Check: `http://127.0.0.1:3000/v1/health` returns `{"status":"ok","uptime":…,"version":…}` (liveness, used for keep-alive pings) and `/v1/health/ready` returns `{"status":"ready"}` (dependencies reachable, `503` otherwise).

### Server layout

```
apps/server/src/
  app.ts          composition root: plugins, then modules under /v1
  server.ts       process entry, graceful shutdown
  config/         validated environment
  plugins/        cross-cutting, registered once (errors, security, websocket)
  middleware/     route hooks (auth checks run before WebSocket upgrade)
  modules/<name>/ feature folders: *.routes.ts -> *.service.ts -> clients
  lib/            shared helpers (AppError, token compare)
```

Routes validate input and call services; services never touch request/reply; provider clients sit behind small interfaces so tests use fakes. Tests in `apps/server/test` mirror this layout.

### Smoke test with real providers (no desktop needed)

With the server running, from `apps/server` (makes paid Deepgram/Groq calls):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/make-sample.ps1
```

```powershell
npx tsx --env-file=.env scripts/smoke.ts sample.wav natural
```

It prints partials, the final text, and time from stop to final.

## 2. Desktop

The Tauri CLI's native module is blocked by Windows Application Control on some machines, so
these steps use Vite + cargo directly.

```powershell
npm run dev -w apps/desktop
```

In a second PowerShell window:

```powershell
cd apps/desktop/src-tauri; cargo run
```

Sign in with your email: Voice sends a one-time code (see Supabase setup). The session is kept in Windows Credential Manager, so you stay signed in. Dev without Supabase: set `$env:VOICE_API_TOKEN` to the server's `APP_API_TOKEN` before `cargo run` and leave the `VITE_SUPABASE_*` values unset.

Server address: users can't change it. A release build uses `VOICE_SERVER_URL` set **when compiling** (e.g. `$env:VOICE_SERVER_URL = "https://your-server.onrender.com"` before `npx tauri build`); default `http://127.0.0.1:3000`. Debug builds also read it at runtime. Languages, Enhanced mode and limits are set by admins in the dashboard (**Settings**).

Use it: focus any text field, press **Ctrl+Shift+Space**, speak, press again (or hold while
speaking and release). Closing the window keeps it in the tray; quit from the tray icon.

## 3. Admin dashboard

A separate web app (`apps/dashboard`) for admins: overview (active users, minutes, error rate, 14-day charts), users (search, paging), and per-user detail (plan, enable/disable, 30-day usage). Only accounts with `app_metadata.role = "admin"` get data; everyone else gets 403 from the server.

Create `apps/dashboard/.env.local`:

- `VITE_API_URL` (default `http://127.0.0.1:3000`)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

```powershell
npm run dev:dashboard
```

Open http://127.0.0.1:5173 and sign in with an admin email. The dashboard doesn't create accounts.

## 4. Deploy

Render Blueprint in `render.yaml` (API + dashboard). Step-by-step, including the UptimeRobot keep-alive: [docs/deploy.md](docs/deploy.md).

## Checks

```powershell
npm run lint
npm run typecheck
npm test
cd apps/desktop/src-tauri; cargo test; cargo clippy -- -D warnings
```

## Known limitations (MVP)

- Windows only so far. macOS needs Accessibility permission for paste; Linux Wayland may block
  global shortcuts and synthetic input.
- Auth is a shared app token, temporary until Supabase sign-in.
- No Gemini fallback yet: if Groq fails, the raw transcript is inserted.
- One server connection per dictation (pre-warmed socket is next).
- Installer not built yet (needs the Tauri CLI; blocked by Application Control here).
