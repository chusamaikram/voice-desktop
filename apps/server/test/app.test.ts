import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { EnhanceError, type Enhancer } from '../src/llm/groq.js';
import { collector, FakeUpstream, TOKEN } from './helpers.js';

let app: FastifyInstance | null = null;

async function makeApp(upstream: FakeUpstream, enhancer: Enhancer | null = null) {
  app = await buildApp({
    appApiToken: TOKEN,
    upstreamFactory: upstream.factory,
    enhancer,
    maxSessionSeconds: 60,
    rateLimitMax: 1000,
    logLevel: 'silent',
  });
  await app.ready();
  return app;
}

const auth = { headers: { authorization: `Bearer ${TOKEN}` } };
const start = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'start', sampleRate: 16000, language: 'en', enhance: null, ...extra });

afterEach(async () => {
  await app?.close();
  app = null;
});

describe('health', () => {
  it('is public and ok', async () => {
    const a = await makeApp(new FakeUpstream());
    const res = await a.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });
});

describe('stt stream auth', () => {
  it('rejects a missing token before upgrading', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    await expect(a.injectWS('/v1/stt/stream')).rejects.toThrow();
    expect(up.handlers).toBeNull();
  });

  it('rejects a wrong token', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    await expect(
      a.injectWS('/v1/stt/stream', { headers: { authorization: 'Bearer nope' } }),
    ).rejects.toThrow();
    expect(up.handlers).toBeNull();
  });
});

describe('stt stream flow', () => {
  it('streams audio, sends partials and a raw final in instant mode', async () => {
    const up = new FakeUpstream();
    up.onFinishSegments = ['world.'];
    const a = await makeApp(up);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);

    ws.send(start());
    await c.next('ready');
    expect(up.opts).toEqual({ sampleRate: 16000, language: 'en' });

    ws.send(Buffer.alloc(640));
    up.handlers?.onSegment({ text: 'Hello', isFinal: true });
    up.handlers?.onSegment({ text: 'wor', isFinal: false });
    const partial = await c.next('partial');
    expect(partial).toMatchObject({ text: 'Hello', stable: 'Hello', interim: '' });
    await new Promise((r) => setTimeout(r, 10));
    const last = c.messages.filter((m) => m.type === 'partial').at(-1);
    expect(last).toMatchObject({ text: 'Hello wor', stable: 'Hello', interim: 'wor' });

    ws.send(JSON.stringify({ type: 'stop' }));
    const final = await c.next('final');
    expect(final).toMatchObject({ text: 'Hello world.', raw: 'Hello world.', enhanced: false });
    expect(up.finished).toBe(true);
    expect(up.audio).toHaveLength(1);
    expect(c.messages.some((m) => m.type === 'enhancing')).toBe(false);
  });

  it('enhances with the requested style when asked', async () => {
    const up = new FakeUpstream();
    up.onFinishSegments = ['um so hello there'];
    const calls: string[] = [];
    const enhancer: Enhancer = async (text, style) => {
      calls.push(style);
      return `Hello there. (${text.length})`;
    };
    const a = await makeApp(up, enhancer);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start({ enhance: 'professional' }));
    await c.next('ready');
    ws.send(JSON.stringify({ type: 'stop' }));
    await c.next('enhancing');
    const final = await c.next('final');
    expect(calls).toEqual(['professional']);
    expect(final).toMatchObject({ enhanced: true, raw: 'um so hello there' });
    expect(final.text).toBe('Hello there. (17)');
  });

  it('falls back to the raw transcript if enhancement fails', async () => {
    const up = new FakeUpstream();
    up.onFinishSegments = ['keep my words'];
    const enhancer: Enhancer = async () => {
      throw new EnhanceError('groq HTTP 503', true);
    };
    const a = await makeApp(up, enhancer);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start({ enhance: 'natural' }));
    await c.next('ready');
    ws.send(JSON.stringify({ type: 'stop' }));
    const final = await c.next('final');
    expect(final).toMatchObject({ text: 'keep my words', enhanced: false });
    expect(typeof final.warning).toBe('string');
  });

  it('returns raw with a warning when enhancement is not configured', async () => {
    const up = new FakeUpstream();
    up.onFinishSegments = ['plain'];
    const a = await makeApp(up, null);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start({ enhance: 'natural' }));
    await c.next('ready');
    ws.send(JSON.stringify({ type: 'stop' }));
    const final = await c.next('final');
    expect(final).toMatchObject({ text: 'plain', enhanced: false });
    expect(final.warning).toMatch(/not configured/);
  });

  it('rejects an invalid start message', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(JSON.stringify({ type: 'start', sampleRate: 999999, language: 'en' }));
    const err = await c.next('error');
    expect(err.code).toBe('bad_request');
    expect(up.handlers).toBeNull();
  });

  it('cancel aborts the upstream and sends no final', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start());
    await c.next('ready');
    const closed = new Promise((r) => ws.on('close', r));
    ws.send(JSON.stringify({ type: 'cancel' }));
    await closed;
    expect(up.aborted).toBe(true);
    expect(c.messages.some((m) => m.type === 'final')).toBe(false);
  });

  it('reports stt_unavailable when the provider fails with no text', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start());
    await c.next('ready');
    up.handlers?.onClose(new Error('deepgram handshake failed (HTTP 401)'));
    const err = await c.next('error');
    expect(err.code).toBe('stt_unavailable');
    expect(String(err.message)).not.toMatch(/401|deepgram/i);
  });

  it('client disconnect aborts the upstream', async () => {
    const up = new FakeUpstream();
    const a = await makeApp(up);
    const ws = await a.injectWS('/v1/stt/stream', auth);
    const c = collector(ws);
    ws.send(start());
    await c.next('ready');
    ws.terminate();
    await new Promise((r) => setTimeout(r, 20));
    expect(up.aborted).toBe(true);
  });
});
