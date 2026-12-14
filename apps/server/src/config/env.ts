export type Env = {
  nodeEnv: string;
  host: string;
  port: number;
  logLevel: string;
  deepgramApiKey: string;
  deepgramModel: string;
  groqApiKey: string | null;
  groqModel: string;
  rateLimitMax: number;
  maxSessionSeconds: number;
  trustProxy: boolean;
  /** Supabase project URL and server (service role / secret) key. */
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  /** Development only: accept APP_API_TOKEN as a dev user. Refused in production. */
  allowStaticToken: boolean;
  appApiToken: string | null;
  freeDailyMinutes: number;
  proDailyMinutes: number;
  corsOrigins: string[];
  /** base64 32 bytes; enables saving provider keys from the dashboard. */
  providerKeysSecret: string | null;
};

export class EnvError extends Error {}

/** Local defaults: Tauri webview, desktop and dashboard dev servers. Set CORS_ORIGINS in production. */
export const DEFAULT_CORS_ORIGINS = [
  'http://tauri.localhost',
  'http://127.0.0.1:1420',
  'http://127.0.0.1:5173', // dashboard dev server
  'http://127.0.0.1:5180', // landing dev server (proxies /admin to the dashboard)
];

function int(raw: string | undefined, name: string, def: number, min: number, max: number): number {
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new EnvError(`${name} must be an integer between ${min} and ${max}`);
  }
  return n;
}

function required(raw: string | undefined, name: string): string {
  if (!raw || raw.trim() === '') throw new EnvError(`${name} is required`);
  return raw.trim();
}

/**
 * Plain http is allowed only for loopback. Origins may also be a `*.localhost`
 * name (always loopback, RFC 6761), which is where the Tauri webview runs on
 * Windows: http://tauri.localhost.
 */
function httpUrl(raw: string, name: string, allowLocalhostSubdomains = false): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new EnvError(`${name} must be a URL`);
  }
  const local =
    u.hostname === '127.0.0.1' ||
    u.hostname === 'localhost' ||
    (allowLocalhostSubdomains && u.hostname.endsWith('.localhost'));
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) {
    throw new EnvError(`${name} must use https`);
  }
  return raw.replace(/\/+$/, '');
}

function keysSecret(raw: string | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(v) || Buffer.from(v, 'base64').length !== 32) {
    throw new EnvError('PROVIDER_KEYS_SECRET must be 32 random bytes, base64-encoded');
  }
  return v;
}

function origins(raw: string | undefined): string[] {
  if (!raw?.trim()) return DEFAULT_CORS_ORIGINS;
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const o of list) {
    if (o === '*') throw new EnvError('CORS_ORIGINS must list exact origins, not *');
    httpUrl(o, 'CORS_ORIGINS', true);
  }
  return list;
}

/** Validates process env at startup. Error messages name variables, never values. */
export function loadEnv(src: Record<string, string | undefined> = process.env): Env {
  const nodeEnv = src.NODE_ENV ?? 'development';
  const allowStaticToken = src.ALLOW_STATIC_TOKEN === 'true';
  if (allowStaticToken && nodeEnv === 'production') {
    throw new EnvError('ALLOW_STATIC_TOKEN must not be true in production');
  }
  let appApiToken: string | null = null;
  if (allowStaticToken) {
    appApiToken = required(src.APP_API_TOKEN, 'APP_API_TOKEN');
    if (appApiToken.length < 24) throw new EnvError('APP_API_TOKEN must be at least 24 characters');
  }

  const groq = src.GROQ_API_KEY?.trim();
  return {
    nodeEnv,
    host: src.HOST?.trim() || '127.0.0.1',
    port: int(src.PORT, 'PORT', 3000, 1, 65535),
    logLevel: src.LOG_LEVEL?.trim() || 'info',
    deepgramApiKey: required(src.DEEPGRAM_API_KEY, 'DEEPGRAM_API_KEY'),
    deepgramModel: src.DEEPGRAM_MODEL?.trim() || 'nova-3',
    groqApiKey: groq ? groq : null,
    groqModel: src.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
    rateLimitMax: int(src.RATE_LIMIT_MAX, 'RATE_LIMIT_MAX', 60, 1, 10_000),
    maxSessionSeconds: int(src.MAX_SESSION_SECONDS, 'MAX_SESSION_SECONDS', 300, 5, 3600),
    trustProxy: src.TRUST_PROXY === 'true',
    supabaseUrl: httpUrl(required(src.SUPABASE_URL, 'SUPABASE_URL'), 'SUPABASE_URL'),
    supabaseServiceRoleKey: required(src.SUPABASE_SERVICE_ROLE_KEY, 'SUPABASE_SERVICE_ROLE_KEY'),
    allowStaticToken,
    appApiToken,
    freeDailyMinutes: int(src.FREE_DAILY_MINUTES, 'FREE_DAILY_MINUTES', 30, 1, 1440),
    proDailyMinutes: int(src.PRO_DAILY_MINUTES, 'PRO_DAILY_MINUTES', 600, 1, 1440),
    corsOrigins: origins(src.CORS_ORIGINS),
    providerKeysSecret: keysSecret(src.PROVIDER_KEYS_SECRET),
  };
}
