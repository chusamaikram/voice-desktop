import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { unauthorized } from '../../lib/errors.js';
import { requireRole } from '../../middleware/require-role.js';
import type { Plan } from '../auth/auth.types.js';
import type { AdminService } from './admin.service.js';
import {
  listUsersQuery,
  listUsersResponse,
  profileSchema,
  summaryQuery,
  summaryResponse,
  updateUserBody,
  userDetailResponse,
  userIdParams,
  userStatsResponse,
} from './admin.schemas.js';

export type AdminRoutesOptions = {
  authenticate: preValidationAsyncHookHandler;
  service: AdminService;
};

/** Every route here: valid token, then admin role, both before validation. */
const adminRoutes: FastifyPluginAsync<AdminRoutesOptions> = async (
  app,
  { authenticate, service },
) => {
  app.addHook('preValidation', authenticate);
  app.addHook('preValidation', requireRole('admin'));

  app.get<{ Querystring: { page: number; limit: number; search?: string } }>(
    '/users',
    { schema: { querystring: listUsersQuery, response: { 200: listUsersResponse } } },
    async (req) => service.listUsers(req.query),
  );

  app.get<{ Querystring: { days: number } }>(
    '/users/stats',
    { schema: { querystring: summaryQuery, response: { 200: userStatsResponse } } },
    async (req) => service.userStats(req.query.days),
  );

  app.get<{ Params: { id: string } }>(
    '/users/:id',
    { schema: { params: userIdParams, response: { 200: userDetailResponse } } },
    async (req) => service.getUser(req.params.id),
  );

  app.patch<{ Params: { id: string }; Body: { plan?: Plan; disabled?: boolean } }>(
    '/users/:id',
    {
      schema: { params: userIdParams, body: updateUserBody, response: { 200: profileSchema } },
    },
    async (req) => {
      if (!req.user) throw unauthorized();
      return service.updateUser(req.user.id, req.params.id, req.body, req.log);
    },
  );

  app.get<{ Querystring: { days: number } }>(
    '/usage/summary',
    { schema: { querystring: summaryQuery, response: { 200: summaryResponse } } },
    async (req) => service.summary(req.query.days),
  );
};

export default adminRoutes;
