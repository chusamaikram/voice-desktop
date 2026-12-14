import { afterEach, describe, expect, it } from 'vitest';
import {
  ALICE,
  BOB,
  DISABLED,
  bearer,
  makeTestApp,
  usage,
  type TestApp,
} from '../../helpers/fakes.js';
import { TOKEN } from '../../helpers/index.js';

let app: TestApp | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

describe('GET /v1/me', () => {
  it('401 without a token or with an invalid one', async () => {
    ({ app } = await makeTestApp());
    expect((await app.inject({ url: '/v1/me' })).statusCode).toBe(401);
    const bad = await app.inject({ url: '/v1/me', headers: { authorization: 'Bearer junk' } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toEqual({ error: 'unauthorized' });
  });

  it('403 for a disabled account', async () => {
    ({ app } = await makeTestApp());
    const res = await app.inject({ url: '/v1/me', headers: bearer(DISABLED) });
    expect(res.statusCode).toBe(403);
  });

  it('403 for the dev static token (it has no profile)', async () => {
    ({ app } = await makeTestApp());
    const res = await app.inject({ url: '/v1/me', headers: { authorization: `Bearer ${TOKEN}` } });
    expect(res.statusCode).toBe(403);
  });

  it('returns only the caller’s own profile and usage', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 15_000));
    await t.usageRepo.insert(usage(BOB, 99_000));
    const res = await app.inject({ url: '/v1/me', headers: bearer(ALICE) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      id: ALICE,
      email: null,
      plan: 'free',
      role: 'user',
      usage: { todayMs: 15_000, dailyLimitMs: 60_000 },
    });
  });

  it('ignores attempts to pick another user via the query string', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(BOB, 99_000));
    const res = await app.inject({ url: `/v1/me?id=${BOB}`, headers: bearer(ALICE) });
    expect(res.json<{ id: string }>().id).toBe(ALICE);
  });

  it('creates a profile on first use', async () => {
    const t = await makeTestApp();
    app = t.app;
    const NEW = '55555555-5555-4555-8555-555555555555';
    const res = await app.inject({ url: '/v1/me', headers: bearer(NEW) });
    expect(res.statusCode).toBe(200);
    expect(t.users.profiles.get(NEW)?.plan).toBe('free');
  });
});

describe('GET /v1/me/usage', () => {
  it('returns own daily totals', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 5_000, new Date('2026-12-13T10:00:00Z')));
    await t.usageRepo.insert(usage(BOB, 7_000, new Date('2026-12-13T10:00:00Z')));
    const res = await app.inject({ url: '/v1/me/usage?days=7', headers: bearer(ALICE) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      days: [{ day: '2026-12-13', audioMs: 5_000, sessions: 1, outputChars: 10 }],
    });
  });

  it('validates days', async () => {
    ({ app } = await makeTestApp());
    for (const q of ['days=0', 'days=91', 'days=abc']) {
      const res = await app.inject({ url: `/v1/me/usage?${q}`, headers: bearer(ALICE) });
      expect(res.statusCode, q).toBe(400);
      expect(res.json()).toEqual({ error: 'bad_request' });
    }
  });

  it('drops unknown query parameters instead of using them', async () => {
    ({ app } = await makeTestApp());
    const res = await app.inject({ url: '/v1/me/usage?days=7&user=x', headers: bearer(ALICE) });
    expect(res.statusCode).toBe(200);
  });
});

describe('CORS', () => {
  it('allows listed origins only', async () => {
    ({ app } = await makeTestApp());
    const ok = await app.inject({
      method: 'OPTIONS',
      url: '/v1/me',
      headers: { origin: 'https://dashboard.test', 'access-control-request-method': 'GET' },
    });
    expect(ok.headers['access-control-allow-origin']).toBe('https://dashboard.test');
    const bad = await app.inject({
      method: 'OPTIONS',
      url: '/v1/me',
      headers: { origin: 'https://evil.test', 'access-control-request-method': 'GET' },
    });
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
