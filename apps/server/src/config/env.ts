export type Env = {
  nodeEnv: string;
  host: string;
  port: number;
  logLevel: string;
  appApiToken: string;
  deepgramApiKey: string;
  deepgramModel: string;
  groqApiKey: string | null;
  groqModel: string;
  rateLimitMax: number;
  maxSessionSeconds: number;
  trustProxy: boolean;
};

export class EnvError extends Error {}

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

/** Validates process env at startup. Error messages name variables, never values. */
export function loadEnv(src: Record<string, string | undefined> = process.env): Env {
  const appApiToken = required(src.APP_API_TOKEN, 'APP_API_TOKEN');
  if (appApiToken.length < 24) throw new EnvError('APP_API_TOKEN must be at least 24 characters');

  const groq = src.GROQ_API_KEY?.trim();
  return {
    nodeEnv: src.NODE_ENV ?? 'development',
    host: src.HOST?.trim() || '127.0.0.1',
    port: int(src.PORT, 'PORT', 3000, 1, 65535),
    logLevel: src.LOG_LEVEL?.trim() || 'info',
    appApiToken,
    deepgramApiKey: required(src.DEEPGRAM_API_KEY, 'DEEPGRAM_API_KEY'),
    deepgramModel: src.DEEPGRAM_MODEL?.trim() || 'nova-3',
    groqApiKey: groq ? groq : null,
    groqModel: src.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
    rateLimitMax: int(src.RATE_LIMIT_MAX, 'RATE_LIMIT_MAX', 60, 1, 10_000),
    maxSessionSeconds: int(src.MAX_SESSION_SECONDS, 'MAX_SESSION_SECONDS', 300, 5, 3600),
    trustProxy: src.TRUST_PROXY === 'true',
  };
}
