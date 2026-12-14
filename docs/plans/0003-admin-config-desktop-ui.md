# Plan 0003: Admin-managed app config, user-only desktop UI

Status: **approved 2026-12-15**.

## Decisions (from the developer)

- Admins control from the dashboard: **usage limits per plan**, **language list**, **Enhanced mode on/off + allowed styles**, **defaults for new users**.
- Limits stay **daily minutes per plan** (reset 00:00 UTC).
- Users keep **mode, style, shortcut, language** in the desktop app, limited to what the admin enabled. No server or technical settings on the desktop.

## Database (new migration)

`app_config`: a single row (`id boolean primary key default true check (id)`):

- `free_daily_minutes`, `pro_daily_minutes` (1–1440)
- `languages text[]`: enabled language codes
- `enhance_enabled boolean`, `enhance_styles text[]`
- `default_mode`, `default_style`, `default_language`
- `updated_at`, `updated_by uuid`

RLS on, no policies, grants to `service_role` only. The browser and desktop never read it directly; they go through the server. The migration seeds the row with today's values (30/600 min, `en` + `multi`, enhancement on, all styles).

## Server

New module `modules/config/` (repository → service → routes):

- **Service:** loads the row and caches it 30 s. If the row is missing, it falls back to the env defaults (`FREE_DAILY_MINUTES` …), so a missing row never breaks dictation.
- **Validation** (one function used by the routes and tests):
  - Languages must come from a server-side allow-list of Deepgram nova-3 codes (verified against Deepgram docs at build time).
  - At least one language must stay enabled.
  - Styles must be a subset of the existing four.
  - Defaults must be inside the enabled lists.
  - Minutes must be 1–1440.
- `GET /v1/config` (signed-in user): enabled languages with labels, enhancement on/off + styles, defaults, and the caller's own plan limit.
- `GET /v1/admin/config`, `PATCH /v1/admin/config` (admin only, same guards as the other admin routes). PATCH accepts only the fields above. Every change writes an audit log line with ids only.

Enforcement moves to config:

- Daily quota comes from config instead of env.
- A dictation start with a disabled language gets `bad_request`.
- If enhancement is off or the style is disabled, the dictation still works but returns raw text with a warning.

## Dashboard

New **Settings** page:

- Limits: Free and Pro minutes per day.
- Languages: checkboxes with labels.
- Enhanced mode: toggle plus style checkboxes.
- New-user defaults: dropdowns showing only enabled options.

It shows a summary of changes before saving, and the server's validation errors appear inline.

## Desktop

**Removed:**

- The Server URL field and the "Save settings" button.
- `serverUrl` from saved settings. Old `settings.json` files still load; the field is ignored.

**Server URL:**

- Baked in at build time (`VOICE_SERVER_URL` at compile time; local builds default to `http://127.0.0.1:3000`).
- A runtime env override stays for development only.

**Account card:**

- Email, plan badge, a usage bar ("12 of 30 min used today") and the reset time.
- Retries if loading fails, and refreshes on window focus and after each dictation. This fixes the "… Plan" stuck state.

**Preferences:**

- Mode: Enhanced is hidden when the admin turns it off.
- Style: only enabled styles.
- Language: a dropdown with names, enabled ones only.
- Shortcut recorder.
- First run uses the admin defaults. If a saved choice gets disabled later, the app falls back to the default and says so.

## Tests

- **Server:**
  - Config validation: bad codes, empty list, defaults outside lists, minute bounds.
  - Permissions: 401/403 on the admin config routes; the PATCH allow-list.
  - `GET /v1/config` is scoped to the caller's plan.
  - Enforcement: disabled language rejected, disabled style falls back, the quota follows config changes.
  - Cache invalidation after PATCH.
- **Desktop:** picking a fallback when a saved choice is disabled; usage bar formatting.
- **Rust:** an old `settings.json` with `serverUrl` still loads; the baked-in URL is used.
- **Dashboard:** config form diff/validation helpers.

## Risks

- **Locking users out by misconfiguration:** validation refuses an empty language list or out-of-range minutes, and a missing row falls back to env defaults.
- **30 s cache:** changes reach the server within 30 s; the desktop picks them up on next focus or dictation.
- **Existing users on a now-disabled language:** handled by the fallback above.

No new dependencies.

## Delivery

One branch `feat/app-config` (off `chore/render-deploy`), committed in three parts: server + migration, dashboard, desktop.
