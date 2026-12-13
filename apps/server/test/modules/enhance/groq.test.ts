import { describe, expect, it } from 'vitest';
import { createGroqEnhancer, EnhanceError } from '../../../src/modules/enhance/providers/groq.js';

describe('createGroqEnhancer', () => {
  const okResponse = (content: string) =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

  it('sends a chat completion and returns cleaned text', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const enhance = createGroqEnhancer({
      apiKey: 'k',
      model: 'openai/gpt-oss-20b',
      fetchImpl: async (url, init) => {
        sent.push({ url: String(url), init: init ?? {} });
        return okResponse(' Hello. ');
      },
    });
    expect(await enhance('hello', 'natural')).toBe('Hello.');
    expect(sent).toHaveLength(1);
    const [req] = sent;
    expect(req?.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(String(req?.init.body)) as Record<string, unknown>;
    expect(body.model).toBe('openai/gpt-oss-20b');
    expect(body.reasoning_effort).toBe('low');
    expect((req?.init.headers as Record<string, string>).Authorization).toBe('Bearer k');
  });

  it('marks 429 and 5xx retryable, 4xx not', async () => {
    const mk = (status: number) =>
      createGroqEnhancer({
        apiKey: 'k',
        model: 'm',
        fetchImpl: async () => new Response('{"error":"secret details"}', { status }),
      });
    await expect(mk(429)('x', 'natural')).rejects.toMatchObject({ retryable: true });
    await expect(mk(503)('x', 'natural')).rejects.toMatchObject({ retryable: true });
    await expect(mk(400)('x', 'natural')).rejects.toMatchObject({ retryable: false });
    await expect(mk(400)('x', 'natural')).rejects.not.toThrow(/secret/);
  });

  it('times out', async () => {
    const enhance = createGroqEnhancer({
      apiKey: 'k',
      model: 'm',
      timeoutMs: 10,
      fetchImpl: (_u, init) =>
        new Promise((_r, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    });
    await expect(enhance('x', 'natural')).rejects.toThrow(/timeout/);
  });

  it('rejects an empty response', async () => {
    const enhance = createGroqEnhancer({
      apiKey: 'k',
      model: 'm',
      fetchImpl: async () => okResponse('   '),
    });
    await expect(enhance('x', 'natural')).rejects.toBeInstanceOf(EnhanceError);
  });
});
