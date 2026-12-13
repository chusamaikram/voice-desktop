import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { OpenAiCompatibleOptions } from '../../../src/modules/enhance/providers/openai-compatible.js';
import { createKeyCipher } from '../../../src/modules/providers/key-cipher.js';
import { createProvidersService } from '../../../src/modules/providers/providers.service.js';
import type { SttUpstreamFactory } from '../../../src/modules/stt/stt.types.js';
import {
  ADMIN,
  ALICE,
  BOB,
  bearer,
  InMemoryProvidersRepo,
  makeTestApp,
  type TestApp,
} from '../../helpers/fakes.js';
import { collector, FakeUpstream, TOKEN } from '../../helpers/index.js';

// Synthetic values only.
const ENV_DG = 'env-deepgram-key-zzzz';
const ENV_GROQ = 'env-groq-key-yyyy';
const DASH_KEY = 'dash-openai-key-SECRET-1234';
const cipher = createKeyCipher(randomBytes(32).toString('base64'));
const env = {
  deepgram: { apiKey: ENV_DG, model: 'nova-3' },
  groq: { apiKey: ENV_GROQ, model: 'openai/gpt-oss-20b' },
};
const publicDns = async () => [{ address: '8.8.8.8' }];
const admin = bearer(ADMIN, true);

let app: TestApp | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

type Built = { stt: { key: string; model: string }[]; llm: OpenAiCompatibleOptions[] };

async function setup(
  opts: { withCipher?: boolean; fetchImpl?: typeof fetch; logs?: string[] } = {},
) {
  const built: Built = { stt: [], llm: [] };
  const upstream = new FakeUpstream();
  const t = await makeTestApp({
    ...(opts.logs && {
      logLevel: 'debug',
      logStream: { write: (line: string) => void opts.logs?.push(line) },
    }),
    upstreamFactory: upstream.factory,
    providers: {
      env,
      cipher: opts.withCipher === false ? null : cipher,
      buildStt: (key, model): SttUpstreamFactory => {
        built.stt.push({ key, model });
        return upstream.factory;
      },
      buildLlm: (o) => {
        built.llm.push(o);
        return async (text) => `enhanced: ${text}`;
      },
      lookup: publicDns,
      ...(opts.fetchImpl && { fetchImpl: opts.fetchImpl }),
    },
  });
  app = t.app;
  return { ...t, built, upstream };
}

const patch = (payload: object, headers = admin) =>
  current().inject({ method: 'PATCH', url: '/v1/admin/providers', headers, payload });
const current = (): TestApp => {
  if (!app) throw new Error('no app');
  return app;
};

describe('admin providers API access', () => {
  it('401/403 on every route; nothing saved', async () => {
    const t = await setup();
    const routes = [
      { method: 'GET' as const, url: '/v1/admin/providers' },
      { method: 'PATCH' as const, url: '/v1/admin/providers', payload: { llmModel: 'x' } },
      {
        method: 'POST' as const,
        url: '/v1/admin/providers/test',
        payload: { kind: 'llm', provider: 'groq', model: 'm' },
      },
    ];
    for (const r of routes) {
      expect(
        (await t.app.inject({ ...r, headers: { authorization: 'Bearer x' } })).statusCode,
      ).toBe(401);
      for (const headers of [bearer(ALICE), { authorization: `Bearer ${TOKEN}` }]) {
        expect((await t.app.inject({ ...r, headers })).statusCode).toBe(403);
      }
    }
    expect(t.providersRepo.saves).toHaveLength(0);
  });
});

describe('admin providers settings', () => {
  it('shows env settings when nothing is saved, with key sources', async () => {
    await setup();
    const body = (await current().inject({ url: '/v1/admin/providers', headers: admin })).json();
    expect(body.stt).toEqual({ provider: 'deepgram', model: 'nova-3' });
    expect(body.llm).toMatchObject({
      enabled: true,
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
    });
    expect(body.keys.deepgram).toEqual({ source: 'env', last4: null, updatedAt: null });
    expect(body.keys.openai.source).toBe('none');
    expect(body.encryptionReady).toBe(true);
    expect(body.catalog.llm.map((p: { id: string }) => p.id)).toEqual([
      'groq',
      'openai',
      'openrouter',
      'gemini',
      'custom',
    ]);
  });

  it('stores keys encrypted, write-only, and never returns or logs them', async () => {
    const logs: string[] = [];
    const t = await setup({ logs });
    const res = await patch({
      llmProvider: 'openai',
      llmModel: 'gpt-6-luna',
      keys: { openai: DASH_KEY },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(DASH_KEY);
    expect(res.body).not.toContain('ciphertext');
    expect(res.json().keys.openai).toMatchObject({ source: 'dashboard', last4: '1234' });
    const stored = JSON.stringify(t.providersRepo.row);
    expect(stored).not.toContain(DASH_KEY);
    expect(cipher.decrypt('openai', t.providersRepo.row?.keys.openai as never)).toBe(DASH_KEY);
    expect(logs.join('\n')).toContain('admin.providers.update');
    expect(logs.join('\n')).not.toContain(DASH_KEY);
    const get = await current().inject({ url: '/v1/admin/providers', headers: admin });
    expect(get.body).not.toContain(DASH_KEY);
  });

  it('removing a dashboard key falls back to the env key', async () => {
    const t = await setup();
    await patch({ keys: { groq: 'dash-groq-key-wwww' } });
    expect(t.providersRepo.row?.keys.groq).toBeDefined();
    const res = await patch({ keys: { groq: '' } });
    expect(res.json().keys.groq.source).toBe('env');
  });

  it('409 when keys are sent but no PROVIDER_KEYS_SECRET is set', async () => {
    await setup({ withCipher: false });
    const res = await patch({ keys: { openai: DASH_KEY } });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'encryption_unavailable' });
  });

  it.each([
    [{ llmProvider: 'evil' }, 'Unknown LLM provider'],
    [{ llmModel: 'bad model name!' }, 'Invalid model name'],
    [{ sttModel: '../x' }, 'Invalid speech-to-text model name'],
    [{ keys: { nope: 'abcdefghijk' } }, 'Unknown provider'],
    [{ keys: { openai: 'short' } }, 'look valid'],
    [{ llmProvider: 'openai' }, 'Add an API key for OpenAI'],
    [{ llmProvider: 'custom', keys: { custom: 'custom-key-12345' } }, 'base URL'],
    [{ customBaseUrl: 'http://api.example.com' }, 'https'],
    [{ customBaseUrl: 'https://169.254.169.254/latest' }, 'IP address'],
  ])('400 for %j', async (payload, detail) => {
    const t = await setup();
    const res = await patch(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().detail).toContain(detail);
    expect(t.providersRepo.saves).toHaveLength(0);
  });

  it('refuses a custom URL whose host resolves to a private address', async () => {
    const t = await makeTestApp({
      providers: { env, cipher, lookup: async () => [{ address: '10.0.0.7' }] },
    });
    app = t.app;
    const res = await patch({
      llmProvider: 'custom',
      customBaseUrl: 'https://looks-public.example.com/v1',
      keys: { custom: 'custom-key-12345' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().detail).toMatch(/public internet host/);
  });
});

describe('dictation uses the saved providers', () => {
  // One dictation per user per test: injectWS doesn't release the session slot.
  const dictate = async (enhance: string | null, user = ALICE) => {
    const ws = await current().injectWS('/v1/stt/stream', { headers: bearer(user) });
    const c = collector(ws);
    ws.send(JSON.stringify({ type: 'start', sampleRate: 16000, language: 'en', enhance }));
    await c.next('ready');
    ws.send(JSON.stringify({ type: 'stop' }));
    const final = await c.next('final');
    ws.terminate();
    await new Promise((r) => setTimeout(r, 20)); // let the server release the session
    return final;
  };

  it('env providers until something is saved, then the dashboard ones', async () => {
    const t = await setup();
    t.upstream.onFinishSegments = ['hello'];
    expect(await dictate(null)).toMatchObject({ text: 'hello' });
    expect(t.built.stt).toHaveLength(0); // env fallback, nothing built

    await patch({
      sttModel: 'nova-2',
      llmProvider: 'custom',
      llmModel: 'my-model',
      customBaseUrl: 'https://llm.example.com/v1',
      keys: { custom: 'custom-key-12345' },
    });
    expect(await dictate('email', BOB)).toMatchObject({ text: 'enhanced: hello', enhanced: true });
    expect(t.built.stt.at(-1)).toEqual({ key: ENV_DG, model: 'nova-2' });
    const llm = t.built.llm.at(-1);
    expect(llm).toMatchObject({
      label: 'custom',
      baseUrl: 'https://llm.example.com/v1',
      apiKey: 'custom-key-12345',
      model: 'my-model',
    });
    expect(llm?.beforeRequest).toBeTypeOf('function');
  });

  it('LLM off in the dashboard means plain text', async () => {
    const t = await setup();
    t.upstream.onFinishSegments = ['hello'];
    await patch({ llmEnabled: false });
    expect(await dictate('email')).toMatchObject({ text: 'hello', enhanced: false });
  });

  it('falls back to env providers when the settings row cannot be read', async () => {
    const t = await setup();
    t.upstream.onFinishSegments = ['hi'];
    t.providersRepo.failReads = true;
    expect(await dictate(null)).toMatchObject({ text: 'hi' });
  });
});

describe('provider test endpoint', () => {
  it('reports ok / generic reasons without echoing the provider body', async () => {
    const calls: { url: string; auth: string }[] = [];
    let status = 200;
    await setup({
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          auth: String((init?.headers as Record<string, string>).Authorization),
        });
        return new Response('{"error":"provider secret detail"}', { status });
      },
    });
    const test = (payload: object) =>
      current().inject({
        method: 'POST',
        url: '/v1/admin/providers/test',
        headers: admin,
        payload,
      });

    expect((await test({ kind: 'stt', provider: 'deepgram', model: 'nova-3' })).json()).toEqual({
      ok: true,
    });
    expect(calls.at(-1)).toEqual({
      url: 'https://api.deepgram.com/v1/projects',
      auth: `Token ${ENV_DG}`,
    });

    status = 401;
    const bad = await test({ kind: 'llm', provider: 'groq', model: 'm', key: 'typed-key-abcdef' });
    expect(bad.json()).toEqual({ ok: false, reason: 'The provider rejected this API key' });
    expect(bad.body).not.toContain('secret detail');
    expect(calls.at(-1)).toEqual({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      auth: 'Bearer typed-key-abcdef',
    });

    const none = await test({ kind: 'llm', provider: 'openai', model: 'm' });
    expect(none.json()).toEqual({ ok: false, reason: 'No API key saved for this provider' });
  });

  it('is rate limited to 5 per minute', async () => {
    await setup({ fetchImpl: async () => new Response('{}', { status: 200 }) });
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await current().inject({
        method: 'POST',
        url: '/v1/admin/providers/test',
        headers: admin,
        payload: { kind: 'stt', provider: 'deepgram', model: 'nova-3' },
      });
      codes.push(r.statusCode);
    }
    expect(codes.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(codes[5]).toBe(429);
  });
});

describe('providers service cache', () => {
  it('caches the runtime and rebuilds after the TTL', async () => {
    const repo = new InMemoryProvidersRepo();
    let t = 0;
    let builds = 0;
    const svc = createProvidersService({
      repo,
      env,
      cipher,
      fallback: { upstreamFactory: new FakeUpstream().factory, enhancer: null },
      buildStt: () => {
        builds++;
        return new FakeUpstream().factory;
      },
      buildLlm: () => async (x) => x,
      cacheMs: 1000,
      now: () => t,
    });
    const log = { info: () => undefined, warn: () => undefined, error: () => undefined } as never;
    repo.row = {
      sttProvider: 'deepgram',
      sttModel: 'nova-3',
      llmEnabled: false,
      llmProvider: 'groq',
      llmModel: 'm',
      customBaseUrl: null,
      keys: {},
      updatedAt: null,
    };
    await svc.runtime(log);
    await svc.runtime(log);
    expect(builds).toBe(1);
    t = 1001;
    await svc.runtime(log);
    expect(builds).toBe(2);
  });
});

describe('GET /v1/admin/users/stats', () => {
  it('admin only; counts by plan', async () => {
    const t = await makeTestApp();
    app = t.app;
    expect(
      (await t.app.inject({ url: '/v1/admin/users/stats', headers: bearer(ALICE) })).statusCode,
    ).toBe(403);
    const res = await t.app.inject({ url: '/v1/admin/users/stats?days=7', headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ total: 4, byPlan: { free: 3, pro: 1 }, disabled: 1 });
  });
});
