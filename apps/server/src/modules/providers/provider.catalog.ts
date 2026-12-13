/**
 * Providers the dashboard can pick. Base URLs are fixed here (never typed by
 * an admin), except "custom", whose URL is validated by safe-url.ts.
 *
 * Verified 2026-12-14 against vendor docs:
 *   Deepgram  https://developers.deepgram.com/docs/models-languages-overview
 *             key check: GET https://api.deepgram.com/v1/projects, "Authorization: Token <key>"
 *   Groq      https://console.groq.com/docs/openai, https://console.groq.com/docs/models
 *   OpenAI    https://developers.openai.com/api/reference/resources/chat (max_completion_tokens)
 *   OpenRouter https://openrouter.ai/docs/api-reference/overview (max_tokens, "org/model" ids)
 *   Gemini    https://ai.google.dev/gemini-api/docs/openai (OpenAI-compatible base URL)
 * Suggested models are hints only; admins may type any model id.
 */
export type SttProviderId = 'deepgram';
export type LlmProviderId = 'groq' | 'openai' | 'openrouter' | 'gemini' | 'custom';
export type ProviderId = SttProviderId | LlmProviderId;

export type LlmProvider = {
  id: LlmProviderId;
  label: string;
  /** Chat-completions base URL ending in /v1-style root; null = admin-supplied (custom). */
  baseUrl: string | null;
  models: string[];
  tokenParam: 'max_completion_tokens' | 'max_tokens';
};

export const STT_PROVIDERS = [
  { id: 'deepgram' as const, label: 'Deepgram', models: ['nova-3', 'nova-2'] },
];

export const LLM_PROVIDERS: LlmProvider[] = [
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: [
      'openai/gpt-oss-20b',
      'openai/gpt-oss-120b',
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
    ],
    tokenParam: 'max_completion_tokens',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-6-luna', 'gpt-5.4-nano', 'gpt-5.4-mini', 'gpt-4.1-nano'],
    tokenParam: 'max_completion_tokens',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['openai/gpt-5.2'],
    tokenParam: 'max_tokens',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: ['gemini-3.8-flash'],
    tokenParam: 'max_tokens',
  },
  {
    id: 'custom',
    label: 'Custom (OpenAI-compatible)',
    baseUrl: null,
    models: [],
    tokenParam: 'max_tokens',
  },
];

export const PROVIDER_IDS: readonly ProviderId[] = ['deepgram', ...LLM_PROVIDERS.map((p) => p.id)];

export const llmProvider = (id: string): LlmProvider | undefined =>
  LLM_PROVIDERS.find((p) => p.id === id);

export const isProviderId = (id: string): id is ProviderId =>
  (PROVIDER_IDS as readonly string[]).includes(id);

export const STT_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const LLM_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
/** API keys: printable, no spaces, sane length. */
export const API_KEY_RE = /^[\x21-\x7e]{8,512}$/;
