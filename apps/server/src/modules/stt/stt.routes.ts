import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import type { Enhancer } from '../enhance/enhance.types.js';
import type { UsageService } from '../usage/usage.service.js';
import type { ActiveSessions } from './active-sessions.js';
import { DictationSession, type ServerMessage } from './stt.session.js';
import type { SttUpstreamFactory } from './stt.types.js';

export type SttRoutesOptions = {
  /** Auth + quota hooks; run before the WebSocket upgrade. */
  guards: preValidationAsyncHookHandler[];
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionSeconds: number;
  usage: UsageService;
  active: ActiveSessions;
};

/** Never cut a dictation shorter than this, even with little quota left. */
const MIN_SESSION_MS = 1000;

const sttRoutes: FastifyPluginAsync<SttRoutesOptions> = async (app, opts) => {
  /** One WebSocket per dictation. Protocol: see stt.session.ts. */
  app.get('/stream', { websocket: true, preValidation: opts.guards }, (socket, req) => {
    const user = req.user;
    const send = (msg: ServerMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
    };

    // Concurrency was checked before the upgrade; acquire now (closes the race).
    const release = user && !user.isDev ? opts.active.tryAcquire(user.id) : () => undefined;
    if (!release) {
      send({ type: 'error', code: 'busy', message: 'Another dictation is already running.' });
      socket.close(1008);
      return;
    }

    let maxSessionMs = opts.maxSessionSeconds * 1000;
    if (req.quota)
      maxSessionMs = Math.min(maxSessionMs, Math.max(MIN_SESSION_MS, req.quota.remainingMs));

    const session = new DictationSession({
      upstreamFactory: opts.upstreamFactory,
      enhancer: opts.enhancer,
      maxSessionMs,
      log: req.log,
      send,
      close: () => socket.close(1000),
      onComplete: (m) => {
        if (user && !user.isDev) opts.usage.record({ userId: user.id, ...m }, req.log);
      },
    });
    socket.on('message', (data, isBinary) => {
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      if (isBinary) session.onAudio(buf);
      else session.onText(buf.toString('utf8'));
    });
    const onGone = () => {
      release();
      session.onClientClose();
    };
    socket.on('close', onGone);
    socket.on('error', onGone);
  });
};

export default sttRoutes;
