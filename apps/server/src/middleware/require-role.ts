import type { preValidationAsyncHookHandler } from 'fastify';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { Role } from '../modules/auth/auth.types.js';

/**
 * Use right after requireUser (also as preValidation), so non-admins get 403
 * before any input is parsed. Role comes from app_metadata via the token.
 */
export function requireRole(role: Role): preValidationAsyncHookHandler {
  return async (req) => {
    if (!req.user) throw unauthorized();
    if (req.user.isDev || req.user.role !== role) throw forbidden();
  };
}
