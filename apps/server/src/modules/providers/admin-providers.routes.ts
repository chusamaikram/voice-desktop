import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { unauthorized } from '../../lib/errors.js';
import { requireRole } from '../../middleware/require-role.js';
import {
  providersPatchBody,
  providersResponse,
  providersTestBody,
  providersTestResponse,
} from './providers.schemas.js';
import type { ProvidersPatch, ProvidersService, TestInput } from './providers.service.js';

export type AdminProvidersRoutesOptions = {
  authenticate: preValidationAsyncHookHandler;
  providers: ProvidersService;
};

/** Admin-only STT/LLM settings. Keys are write-only: never in any response. */
const adminProvidersRoutes: FastifyPluginAsync<AdminProvidersRoutesOptions> = async (
  app,
  { authenticate, providers },
) => {
  app.addHook('preValidation', authenticate);
  app.addHook('preValidation', requireRole('admin'));

  app.get('/', { schema: { response: { 200: providersResponse } } }, async () =>
    providers.adminView(),
  );

  app.patch<{ Body: ProvidersPatch }>(
    '/',
    { schema: { body: providersPatchBody, response: { 200: providersResponse } } },
    async (req) => {
      if (!req.user) throw unauthorized();
      return providers.update(req.user.id, req.body, req.log);
    },
  );

  // Costs money per call: 5 per minute.
  app.post<{ Body: TestInput }>(
    '/test',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: { body: providersTestBody, response: { 200: providersTestResponse } },
    },
    async (req) => providers.test(req.body, req.log),
  );
};

export default adminProvidersRoutes;
