<div align="center">

<img src="apps/landing/public/logo-mark.svg" width="72" height="72" alt="Voice logo" />

# Voice

**Speak anywhere on Windows. Voice types it.**

Press a shortcut in any app, talk, and your words appear live, word by word, right where your cursor is, either exactly as spoken or cleaned up by AI.

</div>

---

## What it is

Voice is a voice-typing app for Windows. It works in every app that accepts text: email, chat, documents, code editors and browsers.

- **Live typing:** words appear as you speak, not after you stop.
- **Two modes:**
  - **Instant** types exactly what you said.
  - **Enhanced** uses AI to clean it up in one of four styles: Natural, Professional, Casual or Email.
- **One shortcut:** `Ctrl + Shift + Space` by default, and you can change it. Tap to start and stop, or hold while you talk.
- **A small floating pill** with a live waveform shows when Voice is listening. Drag it anywhere; it hides itself when you're done.
- **60+ languages,** plus auto-detect for mixed-language speech.
- **Privacy:** transcripts aren't stored; only usage minutes are counted. API keys for the speech and AI services stay on the server, never on your PC.

The project has four parts: the **desktop app**, an **API server**, an **admin dashboard** and a **marketing website**.

## How it works

```
 ┌──────────────── Windows PC ────────────────┐
 │  Voice desktop app (Tauri: Rust + React)   │
 │  shortcut → microphone → live typing       │
 └──────────────┬─────────────────────────────┘
                │ WebSocket (audio in, text out)
 ┌──────────────▼─────────────────────────────┐        ┌──────────────────────┐
 │  Voice API server (Node.js, Fastify)        │──────▶│ Speech-to-text        │
 │  sign-in check, daily limits, usage         │        │ (Deepgram)           │
 │  admin settings, provider keys (encrypted)  │──────▶│ AI clean-up (Groq,    │
 └──────────────┬─────────────────────────────┘        │ OpenAI, OpenRouter,  │
                │                                       │ Gemini or custom)    │
 ┌──────────────▼──────────────┐                        └──────────────────────┘
 │  Supabase (Postgres + Auth) │◀── Admin dashboard (React web app)
 └─────────────────────────────┘
```

1. You press the shortcut. The desktop app remembers which window you were typing in and starts listening.
2. Audio streams to the Voice server, which checks your sign-in and daily limit, then forwards the audio to the speech-to-text service.
3. Words come back as you speak and are typed into your app.
4. In Enhanced mode, the final text is polished by the AI model the admins chose, then inserted.
5. Admins use the dashboard to manage users, daily limits, languages and AI providers. They never need to touch code.

## Tech stack

| Part                 | Built with                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Desktop app          | Tauri 2, Rust (mic capture, global shortcut, typing, Windows Credential Manager), React 19, TypeScript, Tailwind CSS 4 |
| API server           | Node.js 26, Fastify 5, WebSockets, TypeScript, Supabase client, jose (JWT checks)                                      |
| Database and sign-in | Supabase: Postgres with row-level security, email one-time codes                                                       |
| Admin dashboard      | React 19, React Router, Tailwind CSS 4, Vite                                                                           |
| Marketing website    | Static HTML pages built with Vite and Tailwind CSS 4                                                                   |
| Speech and AI        | Deepgram (speech-to-text); any OpenAI-compatible model for Enhanced mode                                               |
| Hosting              | Render (API and static sites), UptimeRobot keep-alive                                                                  |
| Quality              | Vitest, ESLint, Prettier, cargo test/clippy, gitleaks                                                                  |

## Getting started

### What you need

- Windows 10 or 11
- Node.js 26 and npm
- Rust (stable, MSVC), Visual Studio 2022 Build Tools (C++) and WebView2
- A Supabase project and a Deepgram API key. An AI provider key, for example Groq, is optional and enables Enhanced mode.

### 1. Install

```powershell
git clone <this-repo>
cd voice-desktop
npm ci --ignore-scripts
```

### 2. Set up the database

In the Supabase **SQL Editor**, run each file in `supabase/migrations/` in name order. Then change the email templates to send a code; the steps are in the [project guide](docs/PROJECT_GUIDE.md#supabase-setup).

### 3. Configure

Create these files. They're git-ignored; never commit them. The variable names are listed in the [project guide](docs/PROJECT_GUIDE.md#environment-variables).

- `apps/server/.env`: Supabase URL and service key, Deepgram key, and optionally an AI provider key
- `apps/desktop/.env.local`: Supabase URL and publishable key
- `apps/dashboard/.env.local`: API URL, Supabase URL and publishable key

### 4. Run

Start each part in its own terminal:

```powershell
npm run dev:server
```

```powershell
npm run dev -w apps/desktop
```

```powershell
cd apps/desktop/src-tauri; cargo run
```

```powershell
npm run dev:dashboard
```

```powershell
npm run dev:landing
```

### 5. Use it

1. Sign in to the desktop app with your email; you'll get a one-time code.
2. Click into any text field, for example a new email.
3. Press **Ctrl + Shift + Space**, speak, and press it again. You can also hold the shortcut while you talk and let go when you're done.
4. Switch to **Enhanced** in the app to get polished text.

The admin dashboard lives at `/admin/dashboard` on the same site as the landing page (locally: run `npm run dev:landing` and `npm run dev:dashboard`, then open http://127.0.0.1:5180/ for the landing page and http://127.0.0.1:5180/admin/dashboard for the dashboard). The landing page never links to it. To use it, make your account an admin; the SQL is in the [project guide](docs/PROJECT_GUIDE.md#making-an-admin).

## Useful commands

```powershell
npm run lint
```

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
cd apps/desktop/src-tauri; cargo test; cargo clippy -- -D warnings
```

## Documentation

- **[Project guide](docs/PROJECT_GUIDE.md):** the whole product in detail, covering architecture, folders, every package and what it's for, the database, the API, security, configuration and deployment.
- [Deploying to Render](docs/deploy.md)
- [Plans and decisions](docs/plans/)

## Status

This is an early product. It's Windows-only for now and needs an internet connection. The Windows installer and macOS support are not done yet.
