# Plan 0004: STT and LLM provider settings in the dashboard

Status: **approved 2026-12-15**. Change from review: the LLM list also gets a **Custom (OpenAI-compatible)** option with an admin-entered base URL, so new providers can be added from the dashboard. Guarded: https only, no IP literals or private/internal hosts (checked after DNS resolution), no redirects, key only ever sent to that URL.

## Decisions (from the developer)

- Admins choose the speech-to-text (STT) and LLM provider, the model and the API keys in the dashboard. No code change or redeploy is needed for that.
- The current env settings (`DEEPGRAM_*`, `GROQ_*`) stay as the **fallback**.
- Keys are stored **encrypted in Supabase**. They are write-only from the dashboard.
- LLM providers offered: **Groq, OpenAI, OpenRouter, Google Gemini**. All four use the OpenAI-style chat API, so one adapter covers them.

## What changes without code vs. what still needs code

| Change                                            | From the dashboard?                                                                                                              |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| LLM provider (among the four), model, key, on/off | Yes                                                                                                                              |
| Deepgram model or key                             | Yes                                                                                                                              |
| A new STT vendor (e.g. AssemblyAI)                | Needs one adapter file, because each vendor's streaming protocol is different. The registry makes that a small, isolated change. |
| A new LLM vendor with an OpenAI-style API         | Add one line to the provider list (its fixed base URL)                                                                           |

Admins can't type arbitrary base URLs. Base URLs come from a fixed server-side list. This stops a key being sent to an unknown host, and stops the server being used to call internal addresses (SSRF).

## Database (new migration)

`provider_settings`: a single row, service_role only, RLS on, no policies.

- `stt_provider` (`deepgram`), `stt_model`
- `llm_enabled`, `llm_provider` (`groq|openai|openrouter|gemini`), `llm_model`
- `provider_keys`: a map from provider to encrypted key: `{ciphertext, iv, tag, last4, updated_at}`
- `updated_at`, `updated_by`

## Key encryption

- AES-256-GCM using Node's built-in `crypto`, so no new dependency.
- New env var `PROVIDER_KEYS_SECRET` (32 random bytes, base64), set only on Render and in local `.env`. I add the name, not a value, to the README and the Render blueprint (`sync: false`).
- The key's provider name is bound into the encryption as associated data, so a Groq key can't be swapped in as the OpenAI key.
- Keys are never returned by any API. Responses show only `{set: true, last4, updatedAt}`.
- Keys never appear in logs: the audit line lists changed field names only, and the existing logger redaction is extended.
- If `PROVIDER_KEYS_SECRET` is missing, dashboard key saving is turned off with a clear message, and env keys are used.
- If decryption fails (secret rotated), that provider falls back to env and logs one error.

## Server

New module `modules/providers/`:

- `provider.registry.ts`: fixed list of providers.
  - STT: Deepgram, with its model list.
  - LLM: the four providers with fixed base URLs (verified against each vendor's docs when built) and suggested models. Admins may type another model name; it's validated by pattern and by "Test".
- `providers.service.ts`: resolves the active settings in order **DB → env**. Cached 30 s; the cache is cleared on save.
  - Each dictation picks its STT and LLM at start, so changes apply to the next dictation and never cut one off midway.
- Enhancement: the Groq adapter becomes a general **OpenAI-compatible** adapter (base URL + key + model). The current Groq tests carry over.
- Deepgram: the factory takes the model and key per session instead of at boot.
- Admin routes, behind the same guards as the other admin routes (token, then admin role):
  - `GET /v1/admin/providers`: current settings, the provider list, and key status (`set`, `last4`, source `dashboard` or `env`).
  - `PATCH /v1/admin/providers`: allow-listed fields. Keys are sent as `keys: {groq: "..."}`; an empty string removes a stored key, so the env fallback applies.
  - `POST /v1/admin/providers/test`: tests a provider with the given or stored key.
    - LLM: a tiny completion (about 1 token).
    - Deepgram: a key-check call.
    - Rate-limited to 5 per minute per admin because it costs money. Returns ok or a generic reason (`invalid key`, `model not found`, `provider unreachable`); the provider's response body is never echoed.
- Readiness: still ready if env keys exist. A warning is logged when the DB settings can't be used.

## Dashboard

New **Providers** section on the Settings page (or its own tab):

- **Speech-to-text:** provider (Deepgram), model dropdown, key field (password input; shows "Set from dashboard, ends …a1b2" or "Using server env"), and a Test button.
- **Enhancement (LLM):** on/off, provider dropdown, model (suggestions plus free text), key field per provider, and Test.
- **Saving:** a review step first. If the selected provider has no key from either source, saving is blocked with a message.

The desktop app doesn't change; it never sees providers or keys.

## Tests

- **Crypto:** round trip; tamper with the ciphertext, tag or provider name and decryption fails; a wrong secret fails.
- **Service:** DB → env fallback for each part (missing row, missing key, decrypt failure, missing secret).
- **Routes:**
  - 401/403 on every route.
  - Keys never appear in any response or log line (checked with a synthetic key string).
  - Allow-listed fields; unknown provider rejected; a free-text base URL is impossible.
  - Rate limit on Test.
- **Adapter:** each provider sends the right base URL, auth header and model. Errors stay generic.
- **Dictation:** a provider change applies to the next session, not one already running.

## Risks

- **A leaked `PROVIDER_KEYS_SECRET` plus a database dump exposes the keys.** Mitigations: the secret lives only in Render env, never in the database or repo, and keys can be rotated at each vendor.
- **A wrong key or model breaks dictation for everyone.** Mitigations: the Test button, a save is blocked when no key is available, and a bad DB setting falls back to env.
- **An admin account takeover now also controls provider keys.** Admin sign-in is email OTP. Consider requiring a second admin or MFA later (not in this plan).
- **HIGH-RISK change** (secrets and paid APIs): the PR needs two approvals, including a security reviewer, plus `/security-review`.

No new dependencies.

## Delivery

Branch `feat/provider-settings` off `feat/pill-autohide`, committed in three parts:

1. Crypto, migration and providers module.
2. Adapters and dictation wiring.
3. Dashboard.
