export type Role = 'user' | 'admin';
export type Plan = 'free' | 'pro';

/** Claims we trust from a verified Supabase access token. */
export type VerifiedToken = {
  sub: string;
  email: string | null;
  /** From app_metadata.role only (users can't edit app_metadata). */
  role: Role;
};

/** Returns the verified claims, or null for any invalid/expired token. Never throws. */
export type TokenVerifier = (token: string) => Promise<VerifiedToken | null>;

/** The caller, attached to the request by the require-user middleware. */
export type AuthUser = {
  id: string;
  email: string | null;
  role: Role;
  plan: Plan;
  /** Local development via ALLOW_STATIC_TOKEN: no profile, no quota, no usage rows. */
  isDev: boolean;
};

export const DEV_USER: AuthUser = {
  id: 'dev',
  email: null,
  role: 'user',
  plan: 'free',
  isDev: true,
};
