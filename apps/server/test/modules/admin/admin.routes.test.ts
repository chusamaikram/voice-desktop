import { afterEach, describe, expect, it } from 'vitest';
import { escapeLike } from '../../../src/modules/admin/admin.repository.js';
import {
  ADMIN,
  ALICE,
  BOB,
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

const admin = bearer(ADMIN, true);
const routes: { method: 'GET' | 'PATCH'; url: string; payload?: object }[] = [
  { method: 'GET', url: '/v1/admin/users' },
  { method: 'GET', url: `/v1/admin/users/${BOB}` },
  { method: 'PATCH', url: `/v1/admin/users/${BOB}`, payload: { plan: 'pro' } },
  { method: 'GET', url: '/v1/admin/usage/summary' },
];

describe('admin API access', () => {
  it('401 without a valid token on every route', async () => {
    ({ app } = await makeTestApp());
    for (const r of routes) {
      const res = await app.inject({ ...r, headers: { authorization: 'Bearer junk' } });
      expect(res.statusCode, r.url).toBe(401);
    }
  });

  it('403 for normal users and the dev token on every route, before validation', async () => {
    const t = await makeTestApp();
    app = t.app;
    for (const headers of [bearer(ALICE), { authorization: `Bearer ${TOKEN}` }]) {
      for (const r of routes) {
        const res = await app.inject({ ...r, headers });
        expect(res.statusCode, r.url).toBe(403);
        expect(res.json()).toEqual({ error: 'forbidden' });
      }
      // Invalid input from a non-admin is still 403, not 400.
      const bad = await app.inject({ url: '/v1/admin/users/not-a-uuid', headers });
      expect(bad.statusCode).toBe(403);
    }
    expect(t.adminRepo.updates).toHaveLength(0);
  });
});

describe('admin users', () => {
  it('lists users with paging and validated query', async () => {
    ({ app } = await makeTestApp());
    const res = await app.inject({ url: '/v1/admin/users?page=1&limit=2', headers: admin });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ items: unknown[]; total: number; page: number; limit: number }>();
    expect(body).toMatchObject({ total: 4, page: 1, limit: 2 });
    expect(body.items).toHaveLength(2);
    for (const q of ['limit=0', 'limit=101', 'page=0', `search=${'x'.repeat(101)}`]) {
      const r = await app.inject({ url: `/v1/admin/users?${q}`, headers: admin });
      expect(r.statusCode, q).toBe(400);
    }
  });

  it('shows one user with usage; 404 for unknown, 400 for a bad id', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(BOB, 30_000));
    const res = await app.inject({ url: `/v1/admin/users/${BOB}`, headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      profile: { id: BOB, plan: 'pro', disabled: false },
      usage: { todayMs: 30_000, dailyLimitMs: 600_000 },
    });
    const missing = '99999999-9999-4999-8999-999999999999';
    expect(
      (await app.inject({ url: `/v1/admin/users/${missing}`, headers: admin })).statusCode,
    ).toBe(404);
    expect((await app.inject({ url: '/v1/admin/users/1;drop', headers: admin })).statusCode).toBe(
      400,
    );
  });

  it('changes only plan and disabled (allow-list)', async () => {
    const t = await makeTestApp();
    app = t.app;
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/users/${ALICE}`,
      headers: admin,
      payload: { plan: 'pro', role: 'admin', email: 'x@evil.test', id: BOB },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: ALICE, plan: 'pro', email: null });
    expect(t.adminRepo.updates).toEqual([{ id: ALICE, patch: { plan: 'pro' } }]);

    for (const payload of [{}, { plan: 'enterprise' }, { disabled: 'yes' }, { role: 'admin' }]) {
      const r = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/users/${ALICE}`,
        headers: admin,
        payload,
      });
      expect(r.statusCode, JSON.stringify(payload)).toBe(400);
    }
  });

  it('a disabled user is locked out right away', async () => {
    ({ app } = await makeTestApp());
    expect((await app.inject({ url: '/v1/me', headers: bearer(ALICE) })).statusCode).toBe(200);
    await app.inject({
      method: 'PATCH',
      url: `/v1/admin/users/${ALICE}`,
      headers: admin,
      payload: { disabled: true },
    });
    expect((await app.inject({ url: '/v1/me', headers: bearer(ALICE) })).statusCode).toBe(403);
  });

  it('an admin cannot disable themselves', async () => {
    ({ app } = await makeTestApp());
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/users/${ADMIN}`,
      headers: admin,
      payload: { disabled: true },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'cannot_disable_self' });
  });
});

describe('admin usage summary', () => {
  it('aggregates across users', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 10_000));
    await t.usageRepo.insert(usage(BOB, 20_000));
    await t.usageRepo.insert({ ...usage(BOB, 0), outcome: 'error' });
    const res = await app.inject({ url: '/v1/admin/usage/summary?days=7', headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ today: unknown }>().today).toEqual({
      audioMs: 30_000,
      sessions: 3,
      activeUsers: 2,
      errors: 1,
    });
  });
});

describe('escapeLike', () => {
  it('escapes LIKE wildcards', () => {
    expect(escapeLike('a_b%c\\d')).toBe('a\\_b\\%c\\\\d');
  });
});
