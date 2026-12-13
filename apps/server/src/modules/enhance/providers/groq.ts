import { EnhanceError, type Enhancer } from '../enhance.types.js';
import { createOpenAiCompatibleEnhancer } from './openai-compatible.js';

export { EnhanceError, type Enhancer };

// Docs (verified 2026-12-14): https://console.groq.com/docs/openai,
// https://console.groq.com/docs/models
export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export type GroqOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

/** Env-configured enhancer (GROQ_API_KEY): the fallback when the dashboard sets none. */
export function createGroqEnhancer(opts: GroqOptions): Enhancer {
  return createOpenAiCompatibleEnhancer({
    ...opts,
    label: 'groq',
    baseUrl: GROQ_BASE_URL,
    tokenParam: 'max_completion_tokens',
  });
}
