import { readFileSync } from 'node:fs';
import { buildApp } from './app.js';
import { EnvError, loadEnv } from './config/env.js';
import { createServerSupabase, supabaseReachable } from './lib/supabase.js';
import { createSupabaseAdminRepository } from './modules/admin/admin.repository.js';
import { createSupabaseConfigRepository } from './modules/config/config.repository.js';
import { createKeyCipher } from './modules/providers/key-cipher.js';
import { createSupabaseProvidersRepository } from './modules/providers/providers.repository.js';
import { createSupabaseTokenVerifier } from './modules/auth/supabase-token.verifier.js';
import { createGroqEnhancer } from './modules/enhance/providers/groq.js';
import { createDeepgramFactory } from './modules/stt/deepgram.client.js';
import { createSupabaseUsageRepository } from './modules/usage/usage.repository.js';
import { createSupabaseUsersRepository } from './modules/users/users.repository.js';

/** package.json version; src/ and dist/ are both one level below it. */
function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

async function main() {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    if (err instanceof EnvError) {
      console.error(`Config error: ${err.message}. See README for the variables.`);
      process.exit(1);
    }
    throw err;
  }

  const db = createServerSupabase(env.supabaseUrl, env.supabaseServiceRoleKey);

  const app = await buildApp({
    auth: {
      verifyToken: createSupabaseTokenVerifier({
        supabaseUrl: env.supabaseUrl,
        apiKey: env.supabaseServiceRoleKey,
      }),
      staticToken: env.allowStaticToken ? env.appApiToken : null,
    },
    repos: {
      users: createSupabaseUsersRepository(db),
      usage: createSupabaseUsageRepository(db),
      admin: createSupabaseAdminRepository(db),
      config: createSupabaseConfigRepository(db),
      providers: createSupabaseProvidersRepository(db),
    },
    providers: {
      env: {
        deepgram: { apiKey: env.deepgramApiKey, model: env.deepgramModel },
        groq: { apiKey: env.groqApiKey, model: env.groqModel },
      },
      cipher: env.providerKeysSecret ? createKeyCipher(env.providerKeysSecret) : null,
    },
    limits: {
      free: { dailyMinutes: env.freeDailyMinutes },
      pro: { dailyMinutes: env.proDailyMinutes },
    },
    corsOrigins: env.corsOrigins,
    readinessChecks: [{ name: 'supabase', check: () => supabaseReachable(db) }],
    upstreamFactory: createDeepgramFactory(env.deepgramApiKey, env.deepgramModel),
    enhancer: env.groqApiKey
      ? createGroqEnhancer({ apiKey: env.groqApiKey, model: env.groqModel })
      : null,
    maxSessionSeconds: env.maxSessionSeconds,
    rateLimitMax: env.rateLimitMax,
    trustProxy: env.trustProxy,
    logLevel: env.logLevel,
    version: readVersion(),
  });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: env.host, port: env.port });
  app.log.info(
    {
      deepgramModel: env.deepgramModel,
      enhancement: env.groqApiKey ? env.groqModel : 'disabled',
      staticToken: env.allowStaticToken ? 'enabled (dev only)' : 'disabled',
    },
    'voice server ready',
  );
}

void main();
