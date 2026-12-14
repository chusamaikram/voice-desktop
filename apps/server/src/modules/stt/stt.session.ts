import type { FastifyBaseLogger } from 'fastify';
import { EnhanceError, type Enhancer } from '../enhance/enhance.types.js';
import { isEnhanceStyle, type EnhanceStyle } from '../enhance/prompts.js';
import { TranscriptAssembler } from './transcript-assembler.js';
import type { SttUpstream, SttUpstreamFactory } from './stt.types.js';

/**
 * Wire protocol, desktop <-> server (one WebSocket per dictation):
 *   C->S text   {"type":"start","sampleRate":16000,"language":"en","enhance":null|"natural"|...}
 *   C->S binary linear16 mono PCM, little endian
 *   C->S text   {"type":"stop"} | {"type":"cancel"}
 *   S->C text   {"type":"ready"} | {"type":"enhancing"}
 *               {"type":"partial","text","stable","interim"}  stable = locked finals, never revised
 *               {"type":"final","text","raw","enhanced","warning"?}
 *               {"type":"error","code","message"}
 */
export type ServerMessage =
  | { type: 'ready' }
  | { type: 'partial'; text: string; stable: string; interim: string }
  | { type: 'enhancing' }
  | { type: 'final'; text: string; raw: string; enhanced: boolean; warning?: string }
  | { type: 'error'; code: ErrorCode; message: string };

export type ErrorCode = 'bad_request' | 'stt_unavailable' | 'session_timeout' | 'internal' | 'busy';

export type StartMessage = {
  sampleRate: number;
  language: string;
  enhance: EnhanceStyle | null;
};

const LANGUAGE_RE = /^(multi|[a-z]{2,3}(-[A-Za-z0-9]{2,8})?)$/;
export const MAX_ENHANCE_CHARS = 8000;
/** If the provider doesn't close within this after stop, use what we have. */
const FINISH_GRACE_MS = 3000;

/** Validates the client's start message. Returns null if invalid. */
export function parseStart(raw: unknown): StartMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (m.type !== 'start') return null;
  const { sampleRate, language, enhance } = m;
  if (typeof sampleRate !== 'number' || !Number.isInteger(sampleRate)) return null;
  if (sampleRate < 8000 || sampleRate > 48000) return null;
  if (typeof language !== 'string' || !LANGUAGE_RE.test(language)) return null;
  if (enhance !== null && enhance !== undefined && !isEnhanceStyle(enhance)) return null;
  return { sampleRate, language, enhance: enhance ?? null };
}

/** Reported once per started dictation, for usage accounting. No text. */
export type SessionMetrics = {
  startedAt: Date;
  audioMs: number;
  outputChars: number;
  mode: 'instant' | 'enhanced';
  enhanced: boolean;
  /** stop -> transcript ready. */
  sttLatencyMs: number | null;
  enhanceLatencyMs: number | null;
  outcome: 'ok' | 'cancelled' | 'error' | 'timeout';
};

export type SessionDeps = {
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionMs: number;
  log: FastifyBaseLogger;
  send: (msg: ServerMessage) => void;
  close: () => void;
  onComplete?: (metrics: SessionMetrics) => void;
  /** Admin policy for the start message (enabled languages/styles). */
  checkStart?: (start: StartMessage) => StartCheck;
};

export type StartCheck = { start: StartMessage; warning?: string } | { error: string };

type Phase = 'awaiting_start' | 'streaming' | 'finishing' | 'done';

export class DictationSession {
  private phase: Phase = 'awaiting_start';
  private upstream: SttUpstream | null = null;
  private start: StartMessage | null = null;
  private readonly assembler = new TranscriptAssembler();
  private sessionTimer: NodeJS.Timeout | undefined;
  private graceTimer: NodeJS.Timeout | undefined;
  private readonly startedAt = Date.now();
  private audioBytes = 0;
  private stoppedAt: number | null = null;
  private sttLatencyMs: number | null = null;
  private enhanceLatencyMs: number | null = null;
  private timedOut = false;
  private policyWarning: string | undefined;
  private completed = false;

  constructor(private readonly deps: SessionDeps) {}

  onText(raw: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.fail('bad_request', 'invalid message');
    }
    const type = (msg as { type?: unknown } | null)?.type;

    if (this.phase === 'awaiting_start') {
      const start = parseStart(msg);
      if (!start) return this.fail('bad_request', 'invalid start message');
      const checked = this.deps.checkStart?.(start) ?? { start };
      if ('error' in checked) return this.fail('bad_request', checked.error);
      this.policyWarning = checked.warning;
      this.begin(checked.start);
    } else if (type === 'stop') {
      this.stop();
    } else if (type === 'cancel') {
      this.cancel();
    }
  }

  onAudio(chunk: Buffer): void {
    if (this.phase !== 'streaming' || !this.upstream) return;
    this.audioBytes += chunk.length;
    this.upstream.sendAudio(chunk);
  }

  /** Client socket went away. */
  onClientClose(): void {
    if (this.phase === 'done') return;
    this.complete('cancelled', 0, false);
    this.cleanup();
    this.upstream?.abort();
  }

  private begin(start: StartMessage): void {
    this.start = start;
    this.phase = 'streaming';
    this.sessionTimer = setTimeout(() => {
      this.deps.log.info('session hit max duration, finishing');
      this.timedOut = true;
      this.stop();
    }, this.deps.maxSessionMs);

    this.upstream = this.deps.upstreamFactory(
      { sampleRate: start.sampleRate, language: start.language },
      {
        onOpen: () => this.deps.send({ type: 'ready' }),
        onSegment: (seg) => {
          this.assembler.add(seg);
          if (this.phase === 'streaming') {
            this.deps.send({
              type: 'partial',
              text: this.assembler.preview(),
              stable: this.assembler.stable(),
              interim: this.assembler.currentInterim(),
            });
          }
        },
        onClose: (err) => void this.onUpstreamClosed(err),
      },
    );
  }

  private stop(): void {
    if (this.phase !== 'streaming') return;
    this.phase = 'finishing';
    this.stoppedAt = Date.now();
    clearTimeout(this.sessionTimer);
    this.upstream?.finish();
    this.graceTimer = setTimeout(() => {
      this.deps.log.warn('stt provider did not close in time; using partial result');
      this.upstream?.abort();
    }, FINISH_GRACE_MS);
  }

  private cancel(outcome: 'cancelled' | 'error' = 'cancelled'): void {
    if (this.phase === 'done') return;
    this.complete(outcome, 0, false);
    this.cleanup();
    this.upstream?.abort();
    this.deps.close();
  }

  private async onUpstreamClosed(err?: Error): Promise<void> {
    if (this.phase === 'done') return;
    const wasFinishing = this.phase === 'finishing';
    this.cleanup();
    const raw = this.assembler.final();
    if (this.stoppedAt !== null) this.sttLatencyMs = Date.now() - this.stoppedAt;

    if (err && !raw) {
      this.complete('error', 0, false);
      this.deps.log.warn({ err: err.message }, 'stt upstream failed');
      this.deps.send({
        type: 'error',
        code: 'stt_unavailable',
        message: 'Speech service unavailable. Please try again.',
      });
      this.deps.close();
      return;
    }
    if (!wasFinishing && err) {
      this.deps.log.warn({ err: err.message }, 'stt upstream dropped mid-session');
    }

    const enhanced = await this.maybeEnhance(raw);
    const warning = enhanced.warning ?? (raw ? this.policyWarning : undefined);
    const result = warning ? { ...enhanced, warning } : enhanced;
    this.deps.log.info(
      {
        durationMs: Date.now() - this.startedAt,
        audioBytes: this.audioBytes,
        chars: raw.length,
        enhanced: result.enhanced,
      },
      'dictation complete',
    );
    this.complete(this.timedOut ? 'timeout' : 'ok', result.text.length, result.enhanced);
    this.deps.send({ type: 'final', raw, ...result });
    this.deps.close();
  }

  private async maybeEnhance(
    raw: string,
  ): Promise<{ text: string; enhanced: boolean; warning?: string }> {
    const style = this.start?.enhance;
    if (!style || !raw) return { text: raw, enhanced: false };
    if (!this.deps.enhancer) {
      return {
        text: raw,
        enhanced: false,
        warning: 'Enhancement is not configured on the server.',
      };
    }
    if (raw.length > MAX_ENHANCE_CHARS) {
      return { text: raw, enhanced: false, warning: 'Too long to enhance; inserted as spoken.' };
    }
    this.deps.send({ type: 'enhancing' });
    const t0 = Date.now();
    try {
      const text = await this.deps.enhancer(raw, style);
      this.enhanceLatencyMs = Date.now() - t0;
      this.deps.log.info({ enhanceMs: this.enhanceLatencyMs }, 'enhanced');
      return { text, enhanced: true };
    } catch (err) {
      this.enhanceLatencyMs = Date.now() - t0;
      const msg = err instanceof EnhanceError ? err.message : 'unknown';
      this.deps.log.warn({ err: msg, enhanceMs: Date.now() - t0 }, 'enhancement failed');
      return { text: raw, enhanced: false, warning: 'Enhancement failed; inserted as spoken.' };
    }
  }

  private fail(code: ErrorCode, message: string): void {
    this.deps.send({ type: 'error', code, message });
    this.cancel('error');
  }

  /** Report usage once, only for dictations that actually started. */
  private complete(outcome: SessionMetrics['outcome'], outputChars: number, enhanced: boolean) {
    if (this.completed || !this.start) return;
    this.completed = true;
    try {
      this.deps.onComplete?.({
        startedAt: new Date(this.startedAt),
        audioMs: Math.round((this.audioBytes / (this.start.sampleRate * 2)) * 1000),
        outputChars,
        mode: this.start.enhance ? 'enhanced' : 'instant',
        enhanced,
        sttLatencyMs: this.sttLatencyMs,
        enhanceLatencyMs: this.enhanceLatencyMs,
        outcome,
      });
    } catch (err) {
      this.deps.log.error(
        { err: err instanceof Error ? err.message : 'unknown' },
        'onComplete failed',
      );
    }
  }

  private cleanup(): void {
    this.phase = 'done';
    clearTimeout(this.sessionTimer);
    clearTimeout(this.graceTimer);
  }
}
