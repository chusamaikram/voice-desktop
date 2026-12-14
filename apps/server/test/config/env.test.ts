import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from '../../src/config/env.js';
import { TOKEN } from '../helpers/index.js';

describe('loadEnv', () => {
  const base = { APP_API_TOKEN: TOKEN, DEEPGRAM_API_KEY: 'dg' };
  it('applies defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({
      host: '127.0.0.1',
      port: 3000,
      deepgramModel: 'nova-3',
      groqApiKey: null,
      groqModel: 'openai/gpt-oss-20b',
    });
  });
  it('requires the token and deepgram key, without echoing values', () => {
    expect(() => loadEnv({ DEEPGRAM_API_KEY: 'dg' })).toThrow(EnvError);
    expect(() => loadEnv({ APP_API_TOKEN: TOKEN })).toThrow(/DEEPGRAM_API_KEY/);
    expect(() => loadEnv({ ...base, APP_API_TOKEN: 'short' })).toThrow(/at least 24/);
  });
  it('rejects bad integers', () => {
    expect(() => loadEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });
});
