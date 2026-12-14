import Fastify, { type FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { isAuthorized } from './auth.js';
import type { Enhancer } from './llm/groq.js';
import { DictationSession, type ServerMessage } from './stt/session.js';
import type { SttUpstreamFactory } from './stt/types.js';

export type AppOptions = {
  appApiToken: string;
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionSeconds: number;
  rateLimitMax: number;
  /** True behind a reverse proxy (Render) so req.ip is the real client. */
  trustProxy?: boolean;
  logLevel?: string;
};

/** Max size of one WebSocket frame from the desktop (audio chunks are ~1-4 KB). */
const MAX_WS_PAYLOAD = 64 * 1024;

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: opts.logLevel ?? 'info',
      redact: ['req.headers.authorization'],
    },
    bodyLimit: 32 * 1024,
    trustProxy: opts.trustProxy ?? false,
  });

  await app.register(rateLimit, {
    max: opts.rateLimitMax,
    timeWindow: '1 minute',
    keyGenerator: (req) => req.ip || 'unknown',
  });
  await app.register(websocket, { options: { maxPayload: MAX_WS_PAYLOAD } });

  app.get('/v1/health', async () => ({ status: 'ok' }));

  app.get(
    '/v1/stt/stream',
    {
      websocket: true,
      // Runs before the upgrade: unauthenticated clients never get a socket.
      preValidation: async (req, reply) => {
        if (!isAuthorized(req.headers.authorization, opts.appApiToken)) {
          await reply.code(401).send({ error: 'unauthorized' });
        }
      },
    },
    (socket, req) => {
      const send = (msg: ServerMessage) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
      };
      const session = new DictationSession({
        upstreamFactory: opts.upstreamFactory,
        enhancer: opts.enhancer,
        maxSessionMs: opts.maxSessionSeconds * 1000,
        log: req.log,
        send,
        close: () => socket.close(1000),
      });
      socket.on('message', (data, isBinary) => {
        const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
        if (isBinary) session.onAudio(buf);
        else session.onText(buf.toString('utf8'));
      });
      socket.on('close', () => session.onClientClose());
      socket.on('error', () => session.onClientClose());
    },
  );

  app.setErrorHandler((err: { statusCode?: number }, _req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) app.log.error({ err }, 'request failed');
    void reply.code(status).send({
      error: status === 429 ? 'rate_limited' : status >= 500 ? 'internal' : 'bad_request',
    });
  });

  return app;
}
