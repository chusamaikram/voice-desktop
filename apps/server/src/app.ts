import Fastify, { type FastifyInstance } from 'fastify';
import { requireStaticToken } from './middleware/require-static-token.js';
import type { Enhancer } from './modules/enhance/enhance.types.js';
import healthRoutes from './modules/health/health.routes.js';
import { createHealthService, type ReadinessCheck } from './modules/health/health.service.js';
import sttRoutes from './modules/stt/stt.routes.js';
import type { SttUpstreamFactory } from './modules/stt/stt.types.js';
import errorsPlugin from './plugins/errors.js';
import securityPlugin from './plugins/security.js';
import websocketPlugin from './plugins/websocket.js';

export type AppOptions = {
  appApiToken: string;
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionSeconds: number;
  rateLimitMax: number;
  /** True behind a reverse proxy (Render) so req.ip is the real client. */
  trustProxy?: boolean;
  logLevel?: string;
  version?: string;
  readinessChecks?: ReadinessCheck[];
};

/**
 * Composition root: cross-cutting plugins first, then feature modules under
 * /v1. Business logic lives in modules/*; this file only wires them.
 */
export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: opts.logLevel ?? 'info',
      redact: ['req.headers.authorization'],
    },
    bodyLimit: 32 * 1024,
    trustProxy: opts.trustProxy ?? false,
  });

  await app.register(errorsPlugin);
  await app.register(securityPlugin, { rateLimitMax: opts.rateLimitMax });
  await app.register(websocketPlugin);

  await app.register(healthRoutes, {
    prefix: '/v1/health',
    service: createHealthService({
      version: opts.version ?? '0.0.0',
      checks: opts.readinessChecks ?? [],
    }),
  });
  await app.register(sttRoutes, {
    prefix: '/v1/stt',
    authenticate: requireStaticToken(opts.appApiToken),
    upstreamFactory: opts.upstreamFactory,
    enhancer: opts.enhancer,
    maxSessionSeconds: opts.maxSessionSeconds,
  });

  return app;
}
