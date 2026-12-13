import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { forbidden } from '../../lib/errors.js';
import type { UsageService } from '../usage/usage.service.js';
import { meSchema, usageQuerySchema, usageSchema } from './me.schemas.js';

export type MeRoutesOptions = {
  authenticate: preValidationAsyncHookHandler;
  usage: UsageService;
};

/**
 * The signed-in user's own data. Everything is scoped by the verified token's
 * subject (request.user.id), never by an id from the URL or body.
 */
const meRoutes: FastifyPluginAsync<MeRoutesOptions> = async (app, opts) => {
  app.addHook('preValidation', opts.authenticate);

  app.get('/', { schema: { response: { 200: meSchema } } }, async (req) => {
    const user = req.user;
    if (!user || user.isDev) throw forbidden();
    return {
      id: user.id,
      email: user.email,
      plan: user.plan,
      role: user.role,
      usage: {
        todayMs: await opts.usage.usedTodayMs(user.id),
        dailyLimitMs: await opts.usage.dailyLimitMs(user.plan),
      },
    };
  });

  app.get<{ Querystring: { days: number } }>(
    '/usage',
    { schema: { querystring: usageQuerySchema, response: { 200: usageSchema } } },
    async (req) => {
      const user = req.user;
      if (!user || user.isDev) throw forbidden();
      return { days: await opts.usage.daily(user.id, req.query.days) };
    },
  );
};

export default meRoutes;
