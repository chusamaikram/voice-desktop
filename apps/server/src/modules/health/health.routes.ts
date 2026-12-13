import type { FastifyPluginAsync } from 'fastify';
import type { HealthService } from './health.service.js';

export type HealthRoutesOptions = { service: HealthService };

// Cheap, unauthenticated and not rate limited: Render's health check and the
// UptimeRobot keep-alive ping hit these every few minutes.
const routeConfig = { rateLimit: false } as const;

const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (app, { service }) => {
  /** Liveness: the process is up. No dependency calls. */
  app.get(
    '/',
    {
      config: routeConfig,
      logLevel: 'warn',
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              uptime: { type: 'integer' },
              version: { type: 'string' },
            },
          },
        },
      },
    },
    async () => service.liveness(),
  );

  /** Readiness: dependencies reachable. 503 (no details) when not. */
  app.get(
    '/ready',
    {
      config: routeConfig,
      logLevel: 'warn',
      schema: {
        response: {
          '2xx': { type: 'object', properties: { status: { type: 'string' } } },
          '5xx': { type: 'object', properties: { status: { type: 'string' } } },
        },
      },
    },
    async (req, reply) => {
      const { ready, failed } = await service.readiness();
      if (!ready) {
        req.log.warn({ failed }, 'not ready');
        return reply.code(503).send({ status: 'not_ready' });
      }
      return { status: 'ready' };
    },
  );
};

export default healthRoutes;
