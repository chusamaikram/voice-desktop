import { createHash, timingSafeEqual } from 'node:crypto';

const sha = (s: string) => createHash('sha256').update(s).digest();

/** Constant-time check of an "Authorization: Bearer <token>" header. */
export function isAuthorized(header: string | undefined, expectedToken: string): boolean {
  if (!header) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match?.[1]) return false;
  // Hash both sides so lengths match and timingSafeEqual never throws.
  return timingSafeEqual(sha(match[1]), sha(expectedToken));
}
