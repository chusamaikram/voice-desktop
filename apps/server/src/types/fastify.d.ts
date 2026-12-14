import type { AuthUser } from '../modules/auth/auth.types.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by middleware/require-user; null on public routes. */
    user: AuthUser | null;
    /** Set by middleware/require-quota for dictation routes. */
    quota: { remainingMs: number } | null;
  }
}
