import Fastify, { type FastifyInstance } from 'fastify';
import { requireQuota } from './middleware/require-quota.js';
import { requireUser } from './middleware/require-user.js';
import type { AdminRepository } from './modules/admin/admin.repository.js';
import adminRoutes from './modules/admin/admin.routes.js';
import { createAdminService } from './modules/admin/admin.service.js';
import type { TokenVerifier } from './modules/auth/auth.types.js';
import adminConfigRoutes from './modules/config/admin-config.routes.js';
import type { ConfigRepository } from './modules/config/config.repository.js';
import configRoutes from './modules/config/config.routes.js';
import { createConfigService } from './modules/config/config.service.js';
import type { Enhancer } from './modules/enhance/enhance.types.js';
import healthRoutes from './modules/health/health.routes.js';
import { createHealthService, type ReadinessCheck } from './modules/health/health.service.js';
import meRoutes from './modules/me/me.routes.js';
import { ActiveSessions } from './modules/stt/active-sessions.js';
import sttRoutes from './modules/stt/stt.routes.js';
import type { SttUpstreamFactory } from './modules/stt/stt.types.js';
import type { UsageRepository } from './modules/usage/usage.repository.js';
import { createUsageService, type PlanLimits } from './modules/usage/usage.service.js';
import type { UsersRepository } from './modules/users/users.repository.js';
import { createUsersService } from './modules/users/users.service.js';
import authPlugin from './plugins/auth.js';
import corsPlugin from './plugins/cors.js';
import errorsPlugin from './plugins/errors.js';
import securityPlugin from './plugins/security.js';
import websocketPlugin from './plugins/websocket.js';

export type AppOptions = {
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionSeconds: number;
  rateLimitMax: number;
  auth: {
    verifyToken: TokenVerifier;
    /** Development only: a shared token accepted as a dev user. */
    staticToken?: string | null;
  };
  repos: {
    users: UsersRepository;
    usage: UsageRepository;
    admin: AdminRepository;
    config: ConfigRepository;
  };
  /** Fallback limits, used only if the admin config row can't be read. */
  limits?: PlanLimits;
  corsOrigins?: string[];
  /** True behind a reverse proxy (Render) so req.ip is the real client. */
  trustProxy?: boolean;
  logLevel?: string;
  version?: string;
  readinessChecks?: ReadinessCheck[];
};

export const DEFAULT_LIMITS: PlanLimits = {
  free: { dailyMinutes: 30 },
  pro: { dailyMinutes: 600 },
};

/**
 * Composition root: cross-cutting plugins first, then services, then feature
 * modules under /v1. Business logic lives in modules/*; this file only wires.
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
  await app.register(corsPlugin, { origins: opts.corsOrigins ?? [] });
  await app.register(securityPlugin, { rateLimitMax: opts.rateLimitMax });
  await app.register(authPlugin);
  await app.register(websocketPlugin);

  // Services
  const users = createUsersService({ repo: opts.repos.users });
  const config = createConfigService({
    repo: opts.repos.config,
    fallbackLimits: opts.limits ?? DEFAULT_LIMITS,
  });
  const usage = createUsageService({
    repo: opts.repos.usage,
    limits: async () => (await config.get(app.log)).limits,
  });
  const active = new ActiveSessions(1);
  const authenticate = requireUser({
    verifyToken: opts.auth.verifyToken,
    users,
    staticToken: opts.auth.staticToken ?? null,
  });

  // Modules
  await app.register(healthRoutes, {
    prefix: '/v1/health',
    service: createHealthService({
      version: opts.version ?? '0.0.0',
      checks: opts.readinessChecks ?? [],
    }),
  });
  await app.register(sttRoutes, {
    prefix: '/v1/stt',
    guards: [authenticate, requireQuota({ usage, active })],
    upstreamFactory: opts.upstreamFactory,
    enhancer: opts.enhancer,
    maxSessionSeconds: opts.maxSessionSeconds,
    usage,
    active,
    config,
  });
  await app.register(meRoutes, { prefix: '/v1/me', authenticate, usage });
  await app.register(configRoutes, { prefix: '/v1/config', authenticate, config });
  await app.register(adminConfigRoutes, { prefix: '/v1/admin/config', authenticate, config });
  await app.register(adminRoutes, {
    prefix: '/v1/admin',
    authenticate,
    service: createAdminService({
      repo: opts.repos.admin,
      usersRepo: opts.repos.users,
      users,
      usage,
    }),
  });

  return app;
}
