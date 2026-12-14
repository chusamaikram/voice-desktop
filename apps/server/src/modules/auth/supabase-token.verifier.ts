import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from 'jose';
import type { Role, TokenVerifier, VerifiedToken } from './auth.types.js';

// Docs (verified 2026-12-14):
//   https://supabase.com/docs/guides/auth/jwts         (JWKS path, local verification with jose)
//   https://supabase.com/docs/guides/auth/jwt-fields   (iss = <url>/auth/v1, aud = "authenticated")
//   https://supabase.com/docs/guides/auth/signing-keys (ES256 / RS256; HS256 is legacy)

export type SupabaseVerifierOptions = {
  supabaseUrl: string;
  /** Server key, only used for the legacy HS256 fallback call to Supabase Auth. */
  apiKey: string;
  /** Test seam: a local key set instead of fetching the project's JWKS. */
  jwks?: JWTVerifyGetKey;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function roleFrom(appMetadata: unknown): Role {
  const role = (appMetadata as { role?: unknown } | null | undefined)?.role;
  return role === 'admin' ? 'admin' : 'user';
}

function toVerified(sub: unknown, email: unknown, appMetadata: unknown): VerifiedToken | null {
  if (typeof sub !== 'string' || !UUID_RE.test(sub)) return null;
  return {
    sub,
    email: typeof email === 'string' ? email : null,
    role: roleFrom(appMetadata),
  };
}

/**
 * Verifies Supabase access tokens. Asymmetric tokens (ES256/RS256) are checked
 * locally against the project's cached public keys: no network per request.
 * Legacy HS256 projects are checked by asking Supabase Auth, as Supabase
 * recommends, so no JWT secret is ever stored here.
 */
export function createSupabaseTokenVerifier(opts: SupabaseVerifierOptions): TokenVerifier {
  const issuer = `${opts.supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
  const jwks =
    opts.jwks ??
    createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), {
      cacheMaxAge: 10 * 60_000,
      cooldownDuration: 30_000,
    });
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 3000;

  async function viaAuthServer(token: string): Promise<VerifiedToken | null> {
    try {
      const res = await fetchImpl(`${issuer}/user`, {
        headers: { apikey: opts.apiKey, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const user = (await res.json()) as { id?: unknown; email?: unknown; app_metadata?: unknown };
      return toVerified(user.id, user.email, user.app_metadata);
    } catch {
      return null;
    }
  }

  return async (token) => {
    let alg: string | undefined;
    try {
      alg = decodeProtectedHeader(token).alg;
    } catch {
      return null;
    }
    if (alg === 'HS256') return viaAuthServer(token);

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256'],
        clockTolerance: 5,
        requiredClaims: ['sub', 'exp'],
      }));
    } catch {
      return null;
    }
    return toVerified(payload.sub, payload.email, payload.app_metadata);
  };
}
