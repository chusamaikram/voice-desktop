import type { FastifyBaseLogger, FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import type { DictationProviders } from '../providers/providers.service.js';
import type { ConfigService } from '../config/config.service.js';
import type { AppConfig } from '../config/config.types.js';
import type { UsageService } from '../usage/usage.service.js';
import type { ActiveSessions } from './active-sessions.js';
import { applyStartPolicy } from './start-policy.js';
import { DictationSession, type ServerMessage } from './stt.session.js';

export type SttRoutesOptions = {
  /** Auth + quota hooks; run before the WebSocket upgrade. */
  guards: preValidationAsyncHookHandler[];
  /** STT + LLM for the next dictation (dashboard settings, else env). */
  resolveProviders: (log: FastifyBaseLogger) => Promise<DictationProviders>;
  maxSessionSeconds: number;
  usage: UsageService;
  active: ActiveSessions;
  config: ConfigService;
};

/** Never cut a dictation shorter than this, even with little quota left. */
const MIN_SESSION_MS = 1000;

const sttRoutes: FastifyPluginAsync<SttRoutesOptions> = async (app, opts) => {
  /** One WebSocket per dictation. Protocol: see stt.session.ts. */
  // Admin settings are loaded (cached) before the upgrade, so the policy check
  // on the start message is synchronous and no early audio is dropped.
  const configs = new WeakMap<object, AppConfig>();
  const resolved = new WeakMap<object, DictationProviders>();
  const loadConfig: preValidationAsyncHookHandler = async (req) => {
    const [config, providers] = await Promise.all([
      opts.config.get(req.log),
      opts.resolveProviders(req.log),
    ]);
    configs.set(req, config);
    resolved.set(req, providers);
  };

  app.get(
    '/stream',
    { websocket: true, preValidation: [...opts.guards, loadConfig] },
    (socket, req) => {
      const user = req.user;
      const config = configs.get(req);
      const providers = resolved.get(req);
      if (!providers) {
        socket.close(1011);
        return;
      }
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
        upstreamFactory: providers.upstreamFactory,
        enhancer: providers.enhancer,
        maxSessionMs,
        log: req.log,
        send,
        close: () => socket.close(1000),
        checkStart: (start) => (config ? applyStartPolicy(start, config) : { start }),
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
    },
  );
};

export default sttRoutes;
