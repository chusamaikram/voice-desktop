import { describe, expect, it } from 'vitest';
import {
  isEmptyPatch,
  keyStatusText,
  llmDraft,
  llmPatch,
  llmProblems,
  llmTestBody,
  sttDraft,
  sttPatch,
  sttProblems,
  sttTestBody,
  switchLlmProvider,
  type ProviderSettings,
} from './providers';

const settings: ProviderSettings = {
  stt: { provider: 'deepgram', model: 'nova-3' },
  llm: { enabled: true, provider: 'groq', model: 'llama-3.3-70b', customBaseUrl: null },
  catalog: {
    stt: [{ id: 'deepgram', label: 'Deepgram', models: ['nova-3', 'nova-2'] }],
    llm: [
      {
        id: 'groq',
        label: 'Groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        models: ['llama-3.3-70b'],
      },
      {
        id: 'openai',
        label: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
        models: ['gpt-4o-mini', 'gpt-4o'],
      },
      { id: 'custom', label: 'Custom', baseUrl: null, models: [] },
    ],
  },
  keys: {
    deepgram: { source: 'dashboard', last4: 'a1b2', updatedAt: '2026-12-01T00:00:00Z' },
    groq: { source: 'env', last4: null, updatedAt: null },
  },
  encryptionReady: true,
  updatedAt: null,
};

describe('key status text', () => {
  it('describes where a key comes from without revealing it', () => {
    expect(keyStatusText(settings.keys.deepgram)).toBe('Saved in dashboard · ends in …a1b2');
    expect(keyStatusText({ source: 'dashboard', last4: null, updatedAt: null })).toBe(
      'Saved in dashboard',
    );
    expect(keyStatusText(settings.keys.groq)).toBe('Using server environment key');
    expect(keyStatusText({ source: 'none', last4: null, updatedAt: null })).toBe('Not set');
    expect(keyStatusText(undefined)).toBe('Not set');
  });
});

describe('speech-to-text block', () => {
  it('starts clean with an empty key', () => {
    const d = sttDraft(settings);
    expect(d).toEqual({ model: 'nova-3', key: '' });
    expect(isEmptyPatch(sttPatch(settings, d))).toBe(true);
  });

  it('sends only what changed, keys under the provider id', () => {
    expect(sttPatch(settings, { model: ' nova-2 ', key: '' })).toEqual({ sttModel: 'nova-2' });
    expect(sttPatch(settings, { model: 'nova-3', key: ' secret ' })).toEqual({
      keys: { deepgram: 'secret' },
    });
  });

  it('validates model and key', () => {
    expect(sttProblems({ model: '', key: '' }).model).toMatch(/Enter a model/);
    expect(sttProblems({ model: 'a b', key: '' }).model).toMatch(/spaces/);
    expect(sttProblems({ model: 'x'.repeat(201), key: '' }).model).toMatch(/200/);
    expect(sttProblems({ model: 'nova-3', key: 'has space' }).key).toMatch(/spaces/);
    expect(sttProblems({ model: 'nova-3', key: '' })).toEqual({});
  });

  it('tests with the typed key, or lets the server use its own', () => {
    expect(sttTestBody('deepgram', { model: 'nova-3', key: '' })).toEqual({
      kind: 'stt',
      provider: 'deepgram',
      model: 'nova-3',
    });
    expect(sttTestBody('deepgram', { model: 'nova-3', key: 'k' }).key).toBe('k');
  });
});

describe('language model block', () => {
  it('keeps a shared model when switching provider, else takes the first suggestion', () => {
    const d = llmDraft(settings);
    const openai = switchLlmProvider({ ...d, key: 'typed' }, 'openai', settings.catalog.llm);
    expect(openai.model).toBe('gpt-4o-mini');
    expect(openai.key).toBe('');
    expect(switchLlmProvider({ ...d, model: 'gpt-4o' }, 'openai', settings.catalog.llm).model).toBe(
      'gpt-4o',
    );
    expect(switchLlmProvider(d, 'custom', settings.catalog.llm).model).toBe('');
  });

  it('diffs fields and only sends the base URL for Custom', () => {
    const d = llmDraft(settings);
    expect(isEmptyPatch(llmPatch(settings, d))).toBe(true);
    expect(llmPatch(settings, { ...d, enabled: false })).toEqual({ llmEnabled: false });
    expect(
      llmPatch(settings, {
        ...d,
        provider: 'custom',
        model: 'my-model',
        customBaseUrl: 'https://llm.example.com/v1',
        key: 'k',
      }),
    ).toEqual({
      llmProvider: 'custom',
      llmModel: 'my-model',
      customBaseUrl: 'https://llm.example.com/v1',
      keys: { custom: 'k' },
    });
    expect(llmPatch(settings, { ...d, customBaseUrl: 'https://ignored.example.com' })).toEqual({});
  });

  it('requires an https base URL for Custom only', () => {
    const d = llmDraft(settings);
    expect(llmProblems(d)).toEqual({});
    expect(
      llmProblems({ ...d, provider: 'custom', customBaseUrl: 'http://x.example.com' }).baseUrl,
    ).toMatch(/https/);
    expect(
      llmProblems({ ...d, provider: 'custom', customBaseUrl: 'https://x.example.com' }),
    ).toEqual({});
    expect(llmProblems({ ...d, model: ' ' }).model).toMatch(/Enter a model/);
  });

  it('builds the test body', () => {
    const d = {
      ...llmDraft(settings),
      provider: 'custom' as const,
      customBaseUrl: ' https://x.example.com ',
      model: 'm',
    };
    expect(llmTestBody(d)).toEqual({
      kind: 'llm',
      provider: 'custom',
      model: 'm',
      baseUrl: 'https://x.example.com',
    });
    expect(llmTestBody(llmDraft(settings))).toEqual({
      kind: 'llm',
      provider: 'groq',
      model: 'llama-3.3-70b',
    });
  });
});
