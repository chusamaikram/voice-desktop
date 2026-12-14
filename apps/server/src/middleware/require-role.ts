import type { preHandlerAsyncHookHandler } from 'fastify';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { Role } from '../modules/auth/auth.types.js';

/** Use after requireUser. 403 unless the user's role (from app_metadata) matches. */
export function requireRole(role: Role): preHandlerAsyncHookHandler {
  return async (req) => {
    if (!req.user) throw unauthorized();
    if (req.user.isDev || req.user.role !== role) throw forbidden();
  };
}
