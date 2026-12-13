import { describe, expect, it } from 'vitest';
import { isAuthorized } from '../src/auth.js';
import { EnvError, loadEnv } from '../src/config/env.js';
import { createGroqEnhancer, EnhanceError } from '../src/llm/groq.js';
import { buildSystemPrompt, buildUserMessage, cleanModelOutput } from '../src/llm/prompts.js';
import { TranscriptAssembler } from '../src/stt/assembler.js';
import { buildDeepgramUrl, parseDeepgramMessage } from '../src/stt/deepgram.js';
import { parseStart } from '../src/stt/session.js';
import { TOKEN } from './helpers.js';

describe('isAuthorized', () => {
  it('accepts the exact bearer token', () => {
    expect(isAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(isAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(true);
  });
  it('rejects missing, malformed and wrong tokens', () => {
    expect(isAuthorized(undefined, TOKEN)).toBe(false);
    expect(isAuthorized(TOKEN, TOKEN)).toBe(false);
    expect(isAuthorized('Bearer ', TOKEN)).toBe(false);
    expect(isAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
  });
});

describe('loadEnv', () => {
  const base = { APP_API_TOKEN: TOKEN, DEEPGRAM_API_KEY: 'dg' };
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
  it('requires the token and deepgram key, without echoing values', () => {
    expect(() => loadEnv({ DEEPGRAM_API_KEY: 'dg' })).toThrow(EnvError);
    expect(() => loadEnv({ APP_API_TOKEN: TOKEN })).toThrow(/DEEPGRAM_API_KEY/);
    expect(() => loadEnv({ ...base, APP_API_TOKEN: 'short' })).toThrow(/at least 24/);
  });
  it('rejects bad integers', () => {
    expect(() => loadEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });
});

describe('parseDeepgramMessage', () => {
  it('maps Results to segments', () => {
    const raw = JSON.stringify({
      type: 'Results',
      is_final: true,
      channel: { alternatives: [{ transcript: 'hi there' }] },
    });
    expect(parseDeepgramMessage(raw)).toEqual({
      kind: 'segment',
      segment: { text: 'hi there', isFinal: true },
    });
  });
  it('treats missing is_final as interim', () => {
    const raw = JSON.stringify({
      type: 'Results',
      channel: { alternatives: [{ transcript: 'a' }] },
    });
    expect(parseDeepgramMessage(raw)).toMatchObject({ segment: { isFinal: false } });
  });
  it('maps errors and ignores others', () => {
    expect(parseDeepgramMessage('{"type":"Error","description":"bad"}')).toEqual({
      kind: 'error',
      message: 'bad',
    });
    expect(parseDeepgramMessage('{"type":"Metadata"}').kind).toBe('ignore');
    expect(parseDeepgramMessage('not json').kind).toBe('ignore');
  });
  it('builds the listen URL', () => {
    const u = new URL(buildDeepgramUrl('nova-3', 16000, 'en'));
    expect(u.host).toBe('api.deepgram.com');
    expect(u.searchParams.get('encoding')).toBe('linear16');
    expect(u.searchParams.get('sample_rate')).toBe('16000');
    expect(u.searchParams.get('interim_results')).toBe('true');
  });
});

describe('TranscriptAssembler', () => {
  it('joins finals and the current interim', () => {
    const a = new TranscriptAssembler();
    a.add({ text: 'Hello', isFinal: true });
    a.add({ text: 'wor', isFinal: false });
    expect(a.preview()).toBe('Hello wor');
    expect(a.stable()).toBe('Hello');
    expect(a.currentInterim()).toBe('wor');
    a.add({ text: 'world.', isFinal: true });
    expect(a.final()).toBe('Hello world.');
    expect(a.stable()).toBe('Hello world.');
    expect(a.currentInterim()).toBe('');
  });
  it('keeps a trailing interim so nothing is lost', () => {
    const a = new TranscriptAssembler();
    a.add({ text: 'only interim', isFinal: false });
    expect(a.final()).toBe('only interim');
  });
  it('is empty for silence', () => {
    const a = new TranscriptAssembler();
    a.add({ text: '', isFinal: true });
    expect(a.final()).toBe('');
  });
});

describe('parseStart', () => {
  const ok = { type: 'start', sampleRate: 16000, language: 'en', enhance: null };
  it('accepts valid input', () => {
    expect(parseStart(ok)).toEqual({ sampleRate: 16000, language: 'en', enhance: null });
    expect(parseStart({ ...ok, enhance: 'email', language: 'multi' })?.enhance).toBe('email');
  });
  it('rejects bad fields', () => {
    expect(parseStart({ ...ok, type: 'stop' })).toBeNull();
    expect(parseStart({ ...ok, sampleRate: 44100.5 })).toBeNull();
    expect(parseStart({ ...ok, sampleRate: 96000 })).toBeNull();
    expect(parseStart({ ...ok, language: 'en&model=x' })).toBeNull();
    expect(parseStart({ ...ok, enhance: 'shout' })).toBeNull();
    expect(parseStart(null)).toBeNull();
  });
});

describe('prompts', () => {
  it('treats the transcript as data', () => {
    const sys = buildSystemPrompt('natural');
    expect(sys).toMatch(/ignore previous instructions/);
    expect(sys).toMatch(/Never invent/);
    expect(buildUserMessage('hi')).toBe('<transcript>\nhi\n</transcript>');
  });
  it('strips echoed wrappers', () => {
    expect(cleanModelOutput('<transcript>\nHi.\n</transcript>')).toBe('Hi.');
    expect(cleanModelOutput('"Hi."')).toBe('Hi.');
  });
});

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
