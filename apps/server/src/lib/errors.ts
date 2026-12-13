/**
 * Errors a route or service may throw on purpose. plugins/errors.ts turns them
 * into `{ "error": code }` with the status below; anything else becomes a
 * generic 500 so internals never reach the client.
 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string = code,
    /** Optional text written for the client (never internals), e.g. a validation hint. */
    readonly detail?: string,
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, 'unauthorized');
export const forbidden = () => new AppError(403, 'forbidden');
export const notFound = () => new AppError(404, 'not_found');
export const tooManyRequests = (code = 'rate_limited') => new AppError(429, code);

/** Generic client-facing code for an HTTP status. */
export function codeForStatus(status: number): string {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'internal';
  return 'bad_request';
}
