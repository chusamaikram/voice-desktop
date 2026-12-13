# 0001: Stream audio through our server, not directly to Deepgram

Date: 2026-12-13 · Status: accepted

## Context

ZAPTA rule 1: paid APIs are called only from server code. The original plan streamed audio from
the desktop straight to Deepgram with a short-lived token, which would need a rule exception.

## Decision

Desktop → our Fastify server (one WebSocket per dictation) → Deepgram. The server also runs the
Groq enhancement and returns the final text on the same socket, so Enhanced mode costs no extra
HTTP round trip.

## Latency measures

- Mic opens immediately on the shortcut; audio is queued in Rust while the server connection and
  the Deepgram connection open in parallel, then flushed. No first words are lost.
- Audio is 16 kHz mono linear16 (integer decimation from 48 kHz, no resampler), sent in 40 ms
  frames. The server forwards bytes untouched: no decoding, no DB writes per frame.
- Stop sends `Finalize` + `CloseStream` immediately instead of waiting for silence detection.
- Instant mode pastes as soon as the final text arrives.

## Consequences

- Extra hop adds roughly the client↔server RTT. Host the server close to users and to Deepgram;
  use an always-on Render instance (free tier sleeps).
- Server bandwidth: ~32 KB/s per active dictation.
- Next: keep a pre-warmed desktop↔server socket open between dictations to remove connect time.
