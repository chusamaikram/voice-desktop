import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, type AppOptions } from '../../../src/app.js';
import { createHealthService } from '../../../src/modules/health/health.service.js';
import { FakeUpstream, TOKEN } from '../../helpers/index.js';

let app: FastifyInstance | null = null;

async function makeApp(extra: Partial<AppOptions> = {}) {
  app = await buildApp({
    appApiToken: TOKEN,
    upstreamFactory: new FakeUpstream().factory,
    enhancer: null,
    maxSessionSeconds: 60,
    rateLimitMax: 3,
    logLevel: 'silent',
    version: '1.2.3',
    ...extra,
  });
  await app.ready();
  return app;
}

afterEach(async () => {
  await app?.close();
  app = null;
});

describe('GET /v1/health (liveness)', () => {
  it('is public and reports status, uptime and version', async () => {
    const a = await makeApp();
    const res = await a.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ status: string; uptime: number; version: string }>();
    expect(body.status).toBe('ok');
    expect(body.version).toBe('1.2.3');
    expect(Number.isInteger(body.uptime)).toBe(true);
  });

  it('is not rate limited, so keep-alive pings never fail', async () => {
    const a = await makeApp({ rateLimitMax: 3 });
    for (let i = 0; i < 10; i++) {
      const res = await a.inject({ method: 'GET', url: '/v1/health' });
      expect(res.statusCode).toBe(200);
    }
  });
});

describe('GET /v1/health/ready (readiness)', () => {
  it('is ready when all checks pass', async () => {
    const a = await makeApp({ readinessChecks: [{ name: 'db', check: async () => true }] });
    const res = await a.inject({ method: 'GET', url: '/v1/health/ready' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ready' });
  });

  it('returns 503 without naming the failing dependency', async () => {
    const a = await makeApp({
      readinessChecks: [
        { name: 'db', check: async () => true },
        { name: 'secret-internal-name', check: () => Promise.reject(new Error('boom')) },
      ],
    });
    const res = await a.inject({ method: 'GET', url: '/v1/health/ready' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not_ready' });
    expect(res.body).not.toContain('secret-internal-name');
  });
});

describe('health service', () => {
  it('caches readiness so frequent pings do not hit dependencies', async () => {
    let calls = 0;
    let t = 0;
    const svc = createHealthService({
      version: 'x',
      checks: [{ name: 'db', check: async () => (calls++, true) }],
      cacheMs: 1000,
      now: () => t,
    });
    await svc.readiness();
    await svc.readiness();
    expect(calls).toBe(1);
    t = 1500;
    await svc.readiness();
    expect(calls).toBe(2);
  });

  it('treats a hung check as failed', async () => {
    const svc = createHealthService({
      version: 'x',
      checks: [{ name: 'slow', check: () => new Promise<boolean>(() => undefined) }],
      checkTimeoutMs: 20,
    });
    expect(await svc.readiness()).toEqual({ ready: false, failed: ['slow'] });
  });
});

describe('errors', () => {
  it('unknown routes get a generic 404', async () => {
    const a = await makeApp();
    const res = await a.inject({ method: 'GET', url: '/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'not_found' });
  });
});
