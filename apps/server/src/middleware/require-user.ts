import type { preValidationAsyncHookHandler } from 'fastify';
import { forbidden, unauthorized } from '../lib/errors.js';
import { bearerToken, isAuthorized } from '../lib/static-token.js';
import { DEV_USER, type TokenVerifier } from '../modules/auth/auth.types.js';
import type { UsersService } from '../modules/users/users.service.js';

export type RequireUserDeps = {
  verifyToken: TokenVerifier;
  users: UsersService;
  /** Development only (ALLOW_STATIC_TOKEN): this shared token acts as DEV_USER. */
  staticToken?: string | null;
};

/**
 * 401 unless the request carries a valid Supabase access token; 403 if the
 * account is disabled. Sets request.user. Runs as preValidation so the
 * WebSocket route rejects before upgrading.
 */
export function requireUser(deps: RequireUserDeps): preValidationAsyncHookHandler {
  return async (req) => {
    const header = req.headers.authorization;
    const token = bearerToken(header);
    if (!token) throw unauthorized();

    if (deps.staticToken && isAuthorized(header, deps.staticToken)) {
      req.user = DEV_USER;
      return;
    }

    const claims = await deps.verifyToken(token);
    if (!claims) throw unauthorized();

    const profile = await deps.users.getOrCreate(claims.sub, claims.email);
    if (profile.disabled) throw forbidden();

    req.user = {
      id: claims.sub,
      email: claims.email,
      role: claims.role,
      plan: profile.plan,
      isDev: false,
    };
  };
}
