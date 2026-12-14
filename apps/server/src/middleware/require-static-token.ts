import type { preValidationAsyncHookHandler } from 'fastify';
import { unauthorized } from '../lib/errors.js';
import { isAuthorized } from '../lib/static-token.js';

/**
 * Route hook: 401 unless `Authorization: Bearer <expected>`. Used as
 * preValidation so WebSocket routes reject before the upgrade.
 */
export function requireStaticToken(expected: string): preValidationAsyncHookHandler {
  return async (req) => {
    if (!isAuthorized(req.headers.authorization, expected)) throw unauthorized();
  };
}
