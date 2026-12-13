import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { unauthorized } from '../../lib/errors.js';
import type { ConfigService } from './config.service.js';
import { publicConfigResponse } from './config.schemas.js';
import { SUPPORTED_LANGUAGES } from './config.types.js';

export type ConfigRoutesOptions = {
  authenticate: preValidationAsyncHookHandler;
  config: ConfigService;
};

/** GET /v1/config: what the desktop app may offer this user. */
const configRoutes: FastifyPluginAsync<ConfigRoutesOptions> = async (app, opts) => {
  app.addHook('preValidation', opts.authenticate);

  app.get('/', { schema: { response: { 200: publicConfigResponse } } }, async (req) => {
    const user = req.user;
    if (!user) throw unauthorized();
    const c = await opts.config.get(req.log);
    return {
      languages: c.languages.map((code) => ({ code, label: SUPPORTED_LANGUAGES[code] ?? code })),
      enhance: c.enhance,
      defaults: c.defaults,
      dailyLimitMs: c.limits[user.plan].dailyMinutes * 60_000,
    };
  });
};

export default configRoutes;
