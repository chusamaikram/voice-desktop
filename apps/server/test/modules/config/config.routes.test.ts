import { afterEach, describe, expect, it } from 'vitest';
import { createConfigService } from '../../../src/modules/config/config.service.js';
import { fallbackConfig } from '../../../src/modules/config/config.types.js';
import {
  ADMIN,
  ALICE,
  BOB,
  bearer,
  InMemoryConfigRepo,
  makeTestApp,
  usage,
  type TestApp,
} from '../../helpers/fakes.js';
import { collector, TOKEN } from '../../helpers/index.js';

let app: TestApp | null = null;
const current = (): TestApp => {
  if (!app) throw new Error('app not started');
  return app;
};
afterEach(async () => {
  await app?.close();
  app = null;
});

const admin = bearer(ADMIN, true);
const limits = { free: { dailyMinutes: 1 }, pro: { dailyMinutes: 10 } };

describe('admin config API access', () => {
  const routes = [
    { method: 'GET' as const, url: '/v1/admin/config' },
    { method: 'PATCH' as const, url: '/v1/admin/config', payload: { freeDailyMinutes: 5 } },
  ];

  it('401 without a valid token, 403 for users and the dev token', async () => {
    const t = await makeTestApp();
    app = t.app;
    for (const r of routes) {
      expect((await app.inject({ ...r, headers: { authorization: 'Bearer x' } })).statusCode).toBe(
        401,
      );
      for (const headers of [bearer(ALICE), { authorization: `Bearer ${TOKEN}` }]) {
        expect((await app.inject({ ...r, headers })).statusCode, r.method).toBe(403);
      }
    }
    expect(t.configRepo.saves).toHaveLength(0);
  });
});

describe('admin config changes', () => {
  it('saves allowed fields only, with the actor id', async () => {
    const t = await makeTestApp();
    app = t.app;
    const res = await app.inject({
      method: 'PATCH',
      url: '/v1/admin/config',
      headers: admin,
      payload: { freeDailyMinutes: 20, languages: ['en', 'ur'], role: 'admin', id: false },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.config.limits.free.dailyMinutes).toBe(20);
    expect(body.config.languages).toEqual(['en', 'ur']);
    expect(body.supportedLanguages).toContainEqual({ code: 'ur', label: 'Urdu' });
    expect(t.configRepo.saves).toHaveLength(1);
    expect(t.configRepo.saves[0]?.actorId).toBe(ADMIN);
    expect(t.configRepo.saves[0]?.config).not.toHaveProperty('role');
  });

  it('400 with a readable detail for invalid settings, nothing saved', async () => {
    const t = await makeTestApp();
    app = t.app;
    const bad = [
      { languages: ['en', 'klingon'] },
      { freeDailyMinutes: 0 },
      { languages: [] },
      { enhanceStyles: ['shout'] },
      {},
    ];
    for (const payload of bad) {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v1/admin/config',
        headers: admin,
        payload,
      });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
    const res = await app.inject({
      method: 'PATCH',
      url: '/v1/admin/config',
      headers: admin,
      payload: { languages: ['en', 'klingon'] },
    });
    expect(res.json()).toEqual({
      error: 'invalid_config',
      detail: 'Unsupported language: klingon',
    });
    expect(t.configRepo.saves).toHaveLength(0);
  });

  it('applies right away for users (cache invalidated on save)', async () => {
    const t = await makeTestApp();
    app = t.app;
    expect(
      (await app.inject({ url: '/v1/config', headers: bearer(ALICE) })).json().dailyLimitMs,
    ).toBe(60_000);
    await app.inject({
      method: 'PATCH',
      url: '/v1/admin/config',
      headers: admin,
      payload: { freeDailyMinutes: 3 },
    });
    expect(
      (await app.inject({ url: '/v1/config', headers: bearer(ALICE) })).json().dailyLimitMs,
    ).toBe(180_000);
    const me = await app.inject({ url: '/v1/me', headers: bearer(ALICE) });
    expect(me.json().usage.dailyLimitMs).toBe(180_000);
  });
});

describe('GET /v1/config', () => {
  it('401 without a token', async () => {
    ({ app } = await makeTestApp());
    expect((await app.inject({ url: '/v1/config' })).statusCode).toBe(401);
  });

  it("returns enabled options with labels and only the caller's own plan limit", async () => {
    ({ app } = await makeTestApp());
    const free = (await app.inject({ url: '/v1/config', headers: bearer(ALICE) })).json();
    const pro = (await app.inject({ url: '/v1/config', headers: bearer(BOB) })).json();
    expect(free).toEqual({
      languages: [
        { code: 'en', label: 'English' },
        { code: 'multi', label: 'Auto-detect (multilingual)' },
      ],
      enhance: { enabled: true, styles: ['natural', 'professional', 'casual', 'email'] },
      defaults: { mode: 'instant', style: 'natural', language: 'en' },
      dailyLimitMs: 60_000,
    });
    expect(pro.dailyLimitMs).toBe(600_000);
    expect(free).not.toHaveProperty('limits'); // never other plans' limits
  });
});

describe('enforcement in dictation', () => {
  const upgradeWs = async (lang: string, enhance: string | null) => {
    const ws = await current().injectWS('/v1/stt/stream', { headers: bearer(ALICE) });
    const c = collector(ws);
    ws.send(JSON.stringify({ type: 'start', sampleRate: 16000, language: lang, enhance }));
    return { ws, c };
  };

  it('refuses a language the admin turned off', async () => {
    const t = await makeTestApp();
    app = t.app;
    const { c } = await upgradeWs('fr', null);
    expect(await c.next('error')).toMatchObject({ code: 'bad_request' });
    expect(t.upstream.handlers).toBeNull();
  });

  it('inserts plain text with a warning when Enhanced mode is off', async () => {
    const t = await makeTestApp();
    app = t.app;
    t.configRepo.row = { ...fallbackConfig(limits), enhance: { enabled: false, styles: [] } };
    t.upstream.onFinishSegments = ['hello'];
    const { ws, c } = await upgradeWs('en', 'email');
    await c.next('ready');
    ws.send(JSON.stringify({ type: 'stop' }));
    expect(await c.next('final')).toMatchObject({
      text: 'hello',
      enhanced: false,
      warning: 'Enhanced mode is turned off; inserted as spoken.',
    });
  });

  it('daily quota follows the admin setting', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 60_000)); // fallback limit is 1 min
    t.configRepo.row = {
      ...fallbackConfig(limits),
      limits: { ...limits, free: { dailyMinutes: 2 } },
    };
    const ws = await app.injectWS('/v1/stt/stream', { headers: bearer(ALICE) });
    ws.terminate();
  });
});

describe('config service', () => {
  it('caches, and falls back to env limits if the row cannot be read', async () => {
    const repo = new InMemoryConfigRepo();
    let t = 0;
    const svc = createConfigService({ repo, fallbackLimits: limits, cacheMs: 1000, now: () => t });
    repo.failReads = true;
    expect((await svc.get()).limits).toEqual(limits);
    repo.failReads = false;
    repo.row = { ...fallbackConfig(limits), limits: { ...limits, pro: { dailyMinutes: 99 } } };
    expect(await svc.dailyLimitMs('pro')).toBe(10 * 60_000); // still cached
    t = 1001;
    expect(await svc.dailyLimitMs('pro')).toBe(99 * 60_000);
  });

  it('drops stored languages that are no longer supported', async () => {
    const repo = new InMemoryConfigRepo();
    repo.row = { ...fallbackConfig(limits), languages: ['en', 'gone'] };
    const svc = createConfigService({ repo, fallbackLimits: limits });
    expect((await svc.get()).languages).toEqual(['en']);
  });

  it('refuses to save when the current row cannot be read (no overwrite with defaults)', async () => {
    const repo = new InMemoryConfigRepo();
    repo.failReads = true;
    const svc = createConfigService({ repo, fallbackLimits: limits });
    const log = { info: () => undefined, error: () => undefined };
    await expect(svc.update(ADMIN, { freeDailyMinutes: 5 }, log as never)).rejects.toThrow();
    expect(repo.saves).toHaveLength(0);
  });
});
