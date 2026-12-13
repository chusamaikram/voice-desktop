import WebSocket from 'ws';
import type { SttUpstream, SttUpstreamFactory, TranscriptSegment } from './stt.types.js';

// Docs (verified 2026-12-13):
//   https://developers.deepgram.com/reference/speech-to-text/listen-streaming
//   https://developers.deepgram.com/docs/finalize
//   https://developers.deepgram.com/docs/close-stream
const DEEPGRAM_URL = 'wss://api.deepgram.com/v1/listen';
/** Audio queued while the upstream socket is still connecting (~30 s at 16 kHz). */
const MAX_PENDING_BYTES = 1024 * 1024;

export type DeepgramEvent =
  | { kind: 'segment'; segment: TranscriptSegment }
  | { kind: 'error'; message: string }
  | { kind: 'ignore' };

/** Maps one Deepgram server message to our event model. Pure, unit-tested. */
export function parseDeepgramMessage(raw: string): DeepgramEvent {
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return { kind: 'ignore' };
  }
  if (typeof msg !== 'object' || msg === null) return { kind: 'ignore' };
  const m = msg as Record<string, unknown>;
  if (m.type === 'Results') {
    const channel = m.channel as { alternatives?: { transcript?: unknown }[] } | undefined;
    const text = channel?.alternatives?.[0]?.transcript;
    return {
      kind: 'segment',
      segment: { text: typeof text === 'string' ? text : '', isFinal: m.is_final === true },
    };
  }
  if (m.type === 'Error') {
    return { kind: 'error', message: typeof m.description === 'string' ? m.description : 'error' };
  }
  return { kind: 'ignore' };
}

export function buildDeepgramUrl(model: string, sampleRate: number, language: string): string {
  const params = new URLSearchParams({
    model,
    language,
    encoding: 'linear16',
    sample_rate: String(sampleRate),
    channels: '1',
    interim_results: 'true',
    smart_format: 'true',
    punctuate: 'true',
  });
  return `${DEEPGRAM_URL}?${params.toString()}`;
}

export function createDeepgramFactory(apiKey: string, model: string): SttUpstreamFactory {
  return (opts, handlers): SttUpstream => {
    const ws = new WebSocket(buildDeepgramUrl(model, opts.sampleRate, opts.language), {
      headers: { Authorization: `Token ${apiKey}` },
    });
    let pending: Buffer[] = [];
    let pendingBytes = 0;
    let finishRequested = false;
    let closed = false;
    let upstreamError: Error | undefined;

    const done = (err?: Error) => {
      if (closed) return;
      closed = true;
      pending = [];
      handlers.onClose(err);
    };

    const sendFinish = () => {
      ws.send(JSON.stringify({ type: 'Finalize' }));
      ws.send(JSON.stringify({ type: 'CloseStream' }));
    };

    ws.on('open', () => {
      for (const chunk of pending) ws.send(chunk);
      pending = [];
      pendingBytes = 0;
      handlers.onOpen();
      if (finishRequested) sendFinish();
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const ev = parseDeepgramMessage(data.toString());
      if (ev.kind === 'segment') handlers.onSegment(ev.segment);
      else if (ev.kind === 'error') upstreamError = new Error(`deepgram: ${ev.message}`);
    });
    // Message bodies may echo request details; never log them, only signal failure.
    ws.on('unexpected-response', (_req, res) => {
      done(new Error(`deepgram handshake failed (HTTP ${res.statusCode ?? 0})`));
      ws.terminate();
    });
    ws.on('error', (err) => done(new Error(`deepgram socket error: ${err.message}`)));
    // Deepgram closes after CloseStream once results + Metadata are delivered.
    ws.on('close', () => done(upstreamError));

    return {
      sendAudio(chunk) {
        if (closed || finishRequested) return;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(chunk);
        } else if (ws.readyState === WebSocket.CONNECTING) {
          if (pendingBytes + chunk.length > MAX_PENDING_BYTES) return; // bounded
          pending.push(chunk);
          pendingBytes += chunk.length;
        }
      },
      finish() {
        if (closed || finishRequested) return;
        finishRequested = true;
        if (ws.readyState === WebSocket.OPEN) sendFinish();
      },
      abort() {
        ws.terminate();
        done();
      },
    };
  };
}
