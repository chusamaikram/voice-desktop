import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { unauthorized } from '../../lib/errors.js';
import { requireRole } from '../../middleware/require-role.js';
import type { ConfigService } from './config.service.js';
import { adminConfigPatchBody, adminConfigResponse } from './config.schemas.js';
import { SUPPORTED_LANGUAGES } from './config.types.js';
import type { ConfigPatch } from './config.validation.js';

export type AdminConfigRoutesOptions = {
  authenticate: preValidationAsyncHookHandler;
  config: ConfigService;
};

const supportedLanguages = Object.entries(SUPPORTED_LANGUAGES).map(([code, label]) => ({
  code,
  label,
}));

/** Admin-only: read and change app-wide settings. Auth + role before validation. */
const adminConfigRoutes: FastifyPluginAsync<AdminConfigRoutesOptions> = async (
  app,
  { authenticate, config },
) => {
  app.addHook('preValidation', authenticate);
  app.addHook('preValidation', requireRole('admin'));

  app.get('/', { schema: { response: { 200: adminConfigResponse } } }, async (req) => ({
    config: await config.get(req.log),
    supportedLanguages,
  }));

  app.patch<{ Body: ConfigPatch }>(
    '/',
    { schema: { body: adminConfigPatchBody, response: { 200: adminConfigResponse } } },
    async (req) => {
      if (!req.user) throw unauthorized();
      return {
        config: await config.update(req.user.id, req.body, req.log),
        supportedLanguages,
      };
    },
  );
};

export default adminConfigRoutes;
