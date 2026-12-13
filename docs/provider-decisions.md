# Provider decisions

Verified against official docs on 2026-12-13. Re-check before changing any provider code.

## Speech-to-text: Deepgram (live streaming)

- Endpoint: `wss://api.deepgram.com/v1/listen`, auth header `Authorization: Token <key>` (server only).
- Model: `nova-3` (Deepgram's recommended general-purpose streaming model; configurable via
  `DEEPGRAM_MODEL`). Flux (`/v2/listen`) targets turn-based voice agents, not dictation.
- Params we send: `model, language, encoding=linear16, sample_rate, channels=1,
interim_results=true, smart_format=true, punctuate=true`. `smart_format` and `punctuate`
  default to false, so they are set explicitly.
- Finishing: send `{"type":"Finalize"}` then `{"type":"CloseStream"}`. Deepgram flushes, returns
  final results and Metadata, then closes the socket. We treat the socket close as "done"
  (`from_finalize` is documented as not guaranteed). A 3 s grace timer guards against a stuck close.
- Idle timeout: ~12 s without any client frame (NET-0001). Not hit in normal use because audio
  streams continuously while recording.
- Docs:
  - https://developers.deepgram.com/reference/speech-to-text/listen-streaming
  - https://developers.deepgram.com/docs/finalize
  - https://developers.deepgram.com/docs/close-stream
  - https://developers.deepgram.com/docs/keep-alive
  - https://developers.deepgram.com/docs/models-languages-overview

## Enhancement LLM: Groq

- Endpoint: `POST https://api.groq.com/openai/v1/chat/completions`, `Authorization: Bearer <key>`.
- Model: `openai/gpt-oss-20b` with `reasoning_effort: "low"` (fastest/cheapest production model;
  named replacement for `llama-3.1-8b-instant`, which was shut down 2026-08-16). Configurable via
  `GROQ_MODEL`.
- `max_completion_tokens` (not the deprecated `max_tokens`).
- Errors: 429 and 5xx are retryable; we do not retry yet. Any failure returns the raw transcript.
- Docs:
  - https://console.groq.com/docs/api-reference#chat-create
  - https://console.groq.com/docs/models
  - https://console.groq.com/docs/deprecations
  - https://console.groq.com/docs/rate-limits

## Deferred

- Gemini fallback, Cartesia comparison, Supabase auth: next milestones.
