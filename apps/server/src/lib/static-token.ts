import { createHash, timingSafeEqual } from 'node:crypto';

const sha = (s: string) => createHash('sha256').update(s).digest();

/** The token from an "Authorization: Bearer <token>" header, or null. */
export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

/** Constant-time check of an "Authorization: Bearer <token>" header. */
export function isAuthorized(header: string | undefined, expectedToken: string): boolean {
  const token = bearerToken(header);
  if (!token) return false;
  // Hash both sides so lengths match and timingSafeEqual never throws.
  return timingSafeEqual(sha(token), sha(expectedToken));
}
