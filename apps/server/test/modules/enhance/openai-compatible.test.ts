import { describe, expect, it } from 'vitest';
import { createOpenAiCompatibleEnhancer } from '../../../src/modules/enhance/providers/openai-compatible.js';

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: 'Done.' } }] }), { status: 200 });

describe('OpenAI-compatible enhancer', () => {
  it('posts to <base>/chat/completions with the given token param and no redirects', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const enhance = createOpenAiCompatibleEnhancer({
      label: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1/',
      apiKey: 'k1',
      model: 'org/model',
      tokenParam: 'max_tokens',
      fetchImpl: async (url, init) => {
        sent.push({ url: String(url), init: init ?? {} });
        return ok();
      },
    });
    expect(await enhance('hi', 'casual')).toBe('Done.');
    expect(sent[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent[0]?.init.redirect).toBe('error');
    const body = JSON.parse(String(sent[0]?.init.body)) as Record<string, unknown>;
    expect(body).toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('max_completion_tokens');
    expect(body.model).toBe('org/model');
  });

  it('runs the host check before every request and fails safe', async () => {
    let called = false;
    const enhance = createOpenAiCompatibleEnhancer({
      label: 'custom',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k1',
      model: 'm',
      beforeRequest: () => Promise.reject(new Error('host is not public')),
      fetchImpl: async () => {
        called = true;
        return ok();
      },
    });
    await expect(enhance('hi', 'natural')).rejects.toThrow(/custom network error/);
    expect(called).toBe(false);
  });
});
