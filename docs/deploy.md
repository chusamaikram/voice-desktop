# Deploying to Render

All steps here are done by a person. Nothing deploys automatically.

## 1. Before the first deploy

1. Apply the Supabase migrations in `supabase/migrations/` (README → Supabase setup).
2. Set the email templates to send a code (README → Supabase setup).
3. Make yourself an admin (SQL at the end of the first migration).

## 2. Create the services from the Blueprint

1. Render dashboard → **New → Blueprint** → pick this repository and branch.
2. Render reads `render.yaml` and asks for each `sync: false` value:

| Service      | Variable                        | Value                                                                      |
| ------------ | ------------------------------- | -------------------------------------------------------------------------- |
| voice-server | `DEEPGRAM_API_KEY`              | Deepgram key                                                               |
| voice-server | `GROQ_API_KEY`                  | Groq key (empty = Enhanced mode off)                                       |
| voice-server | `SUPABASE_URL`                  | `https://<ref>.supabase.co`                                                |
| voice-server | `SUPABASE_SERVICE_ROLE_KEY`     | Service role / secret key. **Server only.**                                |
| voice-server | `CORS_ORIGINS`                  | `https://voice-web.onrender.com,http://tauri.localhost` (your site origin) |
| voice-web    | `VITE_API_URL`                  | `https://voice-server.onrender.com`                                        |
| voice-web    | `VITE_SUPABASE_URL`             | same as above                                                              |
| voice-web    | `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable / anon key                                                     |
| voice-web    | `SITE_URL`                      | the site origin, e.g. `https://voice-web.onrender.com`                     |
| voice-web    | `DOWNLOAD_URL`                  | empty until the installer is published                                     |

3. Deploy both services manually (**Manual Deploy → Deploy latest commit**).

`ALLOW_STATIC_TOKEN` must not be set in production; the server refuses to start if it is.

## 3. Check it

- `https://voice-server.onrender.com/v1/health` → `{"status":"ok",...}`
- `https://voice-server.onrender.com/v1/health/ready` → `{"status":"ready"}` (Supabase reachable)
- `/` shows the landing page; `/admin/dashboard` shows the admin sign-in; admin sign-in works and a non-admin gets "not an admin".
- Desktop: build with `$env:VOICE_SERVER_URL = "https://voice-server.onrender.com"` set (the address is fixed at compile time), sign in, dictate.
- Supabase: run `20261215010000_app_config.sql` and `20261215020000_provider_settings.sql`, then open the dashboard: **Configuration** for limits and languages, **AI Providers** for STT/LLM models and keys (needs `PROVIDER_KEYS_SECRET` on the server). Env keys stay as the fallback.

## 4. Keep the free instance awake (UptimeRobot)

Free web services sleep after a period without traffic and the first dictation then waits for a
cold start. Until there are real users:

1. Create a free account at uptimerobot.com.
2. **New monitor** → type **HTTP(s)** → URL `https://voice-server.onrender.com/v1/health` →
   interval **5 minutes**.
3. Optional: alert contact for downtime emails.

`/v1/health` is public, cheap (no database or provider calls), excluded from rate limiting and
logged only at warn level, so pings cost nothing. Don't point the monitor at `/v1/health/ready`:
it checks Supabase (cached 30 s).

## 5. When there are real users

- Change `plan: free` → `plan: starter` for `voice-server` (no sleep; then the UptimeRobot monitor
  becomes plain uptime alerting).
- Dictation concurrency limits are in memory: keep **one** server instance until they move to a
  shared store.
- Consider the region again with real latency numbers from your users.

## 6. Website on Vercel instead (optional)

`vercel.json` deploys the website (landing at `/`, dashboard at `/admin`) the same way as the
`voice-web` service: it runs `npm run build:web`, serves `apps/landing/dist`, rewrites `/admin/*`
to the dashboard and sets the same security headers. Keep **Root Directory** empty (the repo
root), then set `SITE_URL`, `DOWNLOAD_URL`, `VITE_API_URL`, `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` in the Vercel project. Add the Vercel origin (e.g.
`https://<project>.vercel.app`) to the server's `CORS_ORIGINS`. Headers live in two places now:
change `render.yaml` and `vercel.json` together.
