import { readFileSync } from 'node:fs';
import { buildApp } from './app.js';
import { EnvError, loadEnv } from './config/env.js';
import { createGroqEnhancer } from './modules/enhance/providers/groq.js';
import { createDeepgramFactory } from './modules/stt/deepgram.client.js';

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

  const app = await buildApp({
    appApiToken: env.appApiToken,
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
    { deepgramModel: env.deepgramModel, enhancement: env.groqApiKey ? env.groqModel : 'disabled' },
    'voice server ready',
  );
}

void main();
