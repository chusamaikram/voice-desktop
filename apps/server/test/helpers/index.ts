import type {
  SttUpstreamFactory,
  UpstreamHandlers,
  UpstreamOptions,
} from '../../src/modules/stt/stt.types.js';

export const TOKEN = 'test-token-0123456789abcdefghij';

/** Scriptable stand-in for Deepgram. No network. */
export class FakeUpstream {
  handlers: UpstreamHandlers | null = null;
  opts: UpstreamOptions | null = null;
  audio: Buffer[] = [];
  finished = false;
  aborted = false;
  /** If set, finish() emits these finals then closes. */
  onFinishSegments: string[] = [];

  factory: SttUpstreamFactory = (opts, handlers) => {
    this.opts = opts;
    this.handlers = handlers;
    queueMicrotask(() => handlers.onOpen());
    return {
      sendAudio: (c) => this.audio.push(c),
      finish: () => {
        this.finished = true;
        queueMicrotask(() => {
          for (const text of this.onFinishSegments) handlers.onSegment({ text, isFinal: true });
          handlers.onClose();
        });
      },
      abort: () => {
        this.aborted = true;
        handlers.onClose();
      },
    };
  };
}

export type Msg = Record<string, unknown> & { type: string };

/** Collects JSON messages from a ws client and lets tests await a given type. */
export function collector(ws: { on: (ev: string, cb: (d: unknown) => void) => void }) {
  const messages: Msg[] = [];
  const waiters: { type: string; resolve: (m: Msg) => void }[] = [];
  ws.on('message', (d) => {
    const m = JSON.parse(String(d)) as Msg;
    messages.push(m);
    for (const w of waiters.filter((w) => w.type === m.type)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(m);
    }
  });
  return {
    messages,
    next(type: string): Promise<Msg> {
      const found = messages.find((m) => m.type === type);
      if (found) return Promise.resolve(found);
      return new Promise((resolve) => waiters.push({ type, resolve }));
    },
  };
}
