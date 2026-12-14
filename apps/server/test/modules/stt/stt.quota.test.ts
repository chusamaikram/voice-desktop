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
import { collector, FakeUpstream } from '../../helpers/index.js';

let app: TestApp | null = null;
const current = (): TestApp => {
  if (!app) throw new Error('app not started');
  return app;
};
afterEach(async () => {
  await app?.close();
  app = null;
});

const start = JSON.stringify({ type: 'start', sampleRate: 16000, language: 'en', enhance: null });
const upgrade = (headers: Record<string, string>) =>
  current().inject({
    url: '/v1/stt/stream',
    headers: {
      connection: 'upgrade',
      upgrade: 'websocket',
      'sec-websocket-version': '13',
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      ...headers,
    },
  });

describe('dictation with a signed-in user', () => {
  it('rejects bad tokens and disabled users before upgrading', async () => {
    const t = await makeTestApp();
    app = t.app;
    expect((await upgrade({ authorization: 'Bearer junk' })).statusCode).toBe(401);
    expect((await upgrade(bearer(DISABLED))).statusCode).toBe(403);
    expect(t.upstream.handlers).toBeNull();
  });

  it('429 quota_exceeded once the daily minutes are used, before any provider call', async () => {
    const up = new FakeUpstream();
    const t = await makeTestApp({ upstreamFactory: up.factory });
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 60_000)); // free limit in tests: 1 min
    const res = await upgrade(bearer(ALICE));
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: 'quota_exceeded' });
    expect(up.handlers).toBeNull();
  });

  it('a user over quota does not block another user', async () => {
    const t = await makeTestApp();
    app = t.app;
    await t.usageRepo.insert(usage(ALICE, 60_000));
    const ws = await app.injectWS('/v1/stt/stream', { headers: bearer(BOB) });
    ws.terminate();
  });

  it('records usage with audio length and no text', async () => {
    const up = new FakeUpstream();
    up.onFinishSegments = ['hello world'];
    const t = await makeTestApp({ upstreamFactory: up.factory });
    app = t.app;
    const ws = await app.injectWS('/v1/stt/stream', { headers: bearer(ALICE) });
    const c = collector(ws);
    ws.send(start);
    await c.next('ready');
    ws.send(Buffer.alloc(32_000)); // 1 s of 16 kHz mono 16-bit
    ws.send(JSON.stringify({ type: 'stop' }));
    await c.next('final');
    await new Promise((r) => setTimeout(r, 10));
    expect(t.usageRepo.events).toHaveLength(1);
    const e = t.usageRepo.events[0];
    expect(e).toMatchObject({
      userId: ALICE,
      audioMs: 1000,
      outputChars: 'hello world'.length,
      mode: 'instant',
      enhanced: false,
      outcome: 'ok',
    });
    expect(JSON.stringify(e)).not.toContain('hello');
  });

  it('allows one live dictation per user (429 busy for a second)', async () => {
    const t = await makeTestApp();
    app = t.app;
    const first = await app.injectWS('/v1/stt/stream', { headers: bearer(ALICE) });
    const res = await upgrade(bearer(ALICE));
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: 'busy' });
    first.terminate();
    await new Promise((r) => setTimeout(r, 20));
    const again = await app.injectWS('/v1/stt/stream', { headers: bearer(ALICE) });
    again.terminate();
  });

  it('records a cancelled dictation as cancelled', async () => {
    const t = await makeTestApp();
    app = t.app;
    const ws = await app.injectWS('/v1/stt/stream', { headers: bearer(BOB) });
    const c = collector(ws);
    ws.send(start);
    await c.next('ready');
    ws.send(Buffer.alloc(16_000));
    ws.send(JSON.stringify({ type: 'cancel' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(t.usageRepo.events.map((e) => [e.userId, e.outcome, e.audioMs])).toEqual([
      [BOB, 'cancelled', 500],
    ]);
  });
});
