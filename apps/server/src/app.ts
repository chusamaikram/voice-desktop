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
import {
  createOpenAiCompatibleEnhancer,
  type OpenAiCompatibleOptions,
} from './modules/enhance/providers/openai-compatible.js';
import adminProvidersRoutes from './modules/providers/admin-providers.routes.js';
import type { KeyCipher } from './modules/providers/key-cipher.js';
import type { ProvidersRepository } from './modules/providers/providers.repository.js';
import {
  createProvidersService,
  type EnvProviders,
} from './modules/providers/providers.service.js';
import type { Lookup } from './modules/providers/safe-url.js';
import { createDeepgramFactory } from './modules/stt/deepgram.client.js';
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
  /** Env-configured providers: used until an admin saves provider settings. */
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  providers?: {
    env: EnvProviders;
    /** From PROVIDER_KEYS_SECRET; null = keys can't be saved from the dashboard. */
    cipher: KeyCipher | null;
    buildStt?: (apiKey: string, model: string) => SttUpstreamFactory;
    buildLlm?: (opts: OpenAiCompatibleOptions) => Enhancer;
    fetchImpl?: typeof fetch;
    lookup?: Lookup;
  };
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
    providers: ProvidersRepository;
  };
  /** Fallback limits, used only if the admin config row can't be read. */
  limits?: PlanLimits;
  corsOrigins?: string[];
  /** True behind a reverse proxy (Render) so req.ip is the real client. */
  trustProxy?: boolean;
  logLevel?: string;
  /** Tests: capture serialized log lines. */
  logStream?: { write: (line: string) => void };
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
      ...(opts.logStream && { stream: opts.logStream }),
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
  const pOpts = opts.providers;
  const providers = createProvidersService({
    repo: opts.repos.providers,
    env: pOpts?.env ?? {
      deepgram: { apiKey: null, model: 'nova-3' },
      groq: { apiKey: null, model: 'openai/gpt-oss-20b' },
    },
    cipher: pOpts?.cipher ?? null,
    fallback: { upstreamFactory: opts.upstreamFactory, enhancer: opts.enhancer },
    buildStt: pOpts?.buildStt ?? createDeepgramFactory,
    buildLlm: pOpts?.buildLlm ?? createOpenAiCompatibleEnhancer,
    ...(pOpts?.fetchImpl && { fetchImpl: pOpts.fetchImpl }),
    ...(pOpts?.lookup && { lookup: pOpts.lookup }),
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
    resolveProviders: (log) => providers.runtime(log),
    maxSessionSeconds: opts.maxSessionSeconds,
    usage,
    active,
    config,
  });
  await app.register(meRoutes, { prefix: '/v1/me', authenticate, usage });
  await app.register(configRoutes, { prefix: '/v1/config', authenticate, config });
  await app.register(adminConfigRoutes, { prefix: '/v1/admin/config', authenticate, config });
  await app.register(adminProvidersRoutes, {
    prefix: '/v1/admin/providers',
    authenticate,
    providers,
  });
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
