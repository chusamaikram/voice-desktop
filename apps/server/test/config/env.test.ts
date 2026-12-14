import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from '../../src/config/env.js';
import { TOKEN } from '../helpers/index.js';

describe('loadEnv', () => {
  const base = {
    DEEPGRAM_API_KEY: 'dg',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'svc',
  };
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
  it('requires provider and Supabase settings, without echoing values', () => {
    expect(() => loadEnv({ ...base, DEEPGRAM_API_KEY: undefined })).toThrow(/DEEPGRAM_API_KEY/);
    expect(() => loadEnv({ ...base, SUPABASE_URL: undefined })).toThrow(/SUPABASE_URL/);
    expect(() => loadEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: '' })).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
    try {
      loadEnv({ ...base, SUPABASE_URL: 'not a url secret-value' });
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      expect(String(e)).not.toContain('secret-value');
    }
  });
  it('requires https for Supabase except on localhost', () => {
    expect(() => loadEnv({ ...base, SUPABASE_URL: 'http://example.supabase.co' })).toThrow(/https/);
    expect(loadEnv({ ...base, SUPABASE_URL: 'http://127.0.0.1:54321/' }).supabaseUrl).toBe(
      'http://127.0.0.1:54321',
    );
  });
  it('static token is opt-in, needs a strong token and is refused in production', () => {
    expect(loadEnv(base)).toMatchObject({ allowStaticToken: false, appApiToken: null });
    expect(() => loadEnv({ ...base, ALLOW_STATIC_TOKEN: 'true' })).toThrow(/APP_API_TOKEN/);
    expect(() => loadEnv({ ...base, ALLOW_STATIC_TOKEN: 'true', APP_API_TOKEN: 'short' })).toThrow(
      /at least 24/,
    );
    expect(loadEnv({ ...base, ALLOW_STATIC_TOKEN: 'true', APP_API_TOKEN: TOKEN })).toMatchObject({
      allowStaticToken: true,
      appApiToken: TOKEN,
    });
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        ALLOW_STATIC_TOKEN: 'true',
        APP_API_TOKEN: TOKEN,
      }),
    ).toThrow(/production/);
  });
  it('parses CORS origins and rejects wildcards', () => {
    expect(loadEnv(base).corsOrigins).toContain('http://tauri.localhost');
    expect(
      loadEnv({ ...base, CORS_ORIGINS: 'https://a.test, https://b.test' }).corsOrigins,
    ).toEqual(['https://a.test', 'https://b.test']);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: '*' })).toThrow(/exact origins/);
  });
  it('allows the Tauri webview origin over http, but no other plain-http host', () => {
    expect(
      loadEnv({ ...base, CORS_ORIGINS: 'https://voice.test,http://tauri.localhost' }).corsOrigins,
    ).toEqual(['https://voice.test', 'http://tauri.localhost']);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: 'http://voice.test' })).toThrow(/https/);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: 'http://localhost.evil.test' })).toThrow(/https/);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: 'http://tauri.localhost.evil.test' })).toThrow(
      /https/,
    );
    // only origins get the *.localhost allowance
    expect(() => loadEnv({ ...base, SUPABASE_URL: 'http://db.localhost' })).toThrow(/https/);
  });
  it('rejects bad integers', () => {
    expect(() => loadEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('validates PROVIDER_KEYS_SECRET without echoing it', () => {
    expect(loadEnv(base).providerKeysSecret).toBeNull();
    const good = Buffer.alloc(32, 7).toString('base64');
    expect(loadEnv({ ...base, PROVIDER_KEYS_SECRET: good }).providerKeysSecret).toBe(good);
    const short = Buffer.alloc(16, 7).toString('base64');
    expect(() => loadEnv({ ...base, PROVIDER_KEYS_SECRET: short })).toThrow(/PROVIDER_KEYS_SECRET/);
    try {
      loadEnv({ ...base, PROVIDER_KEYS_SECRET: short });
    } catch (e) {
      expect(String(e)).not.toContain(short);
    }
  });
});
