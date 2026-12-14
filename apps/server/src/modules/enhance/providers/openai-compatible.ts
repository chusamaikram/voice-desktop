import { buildSystemPrompt, buildUserMessage, cleanModelOutput } from '../prompts.js';
import { EnhanceError, type Enhancer } from '../enhance.types.js';

export type OpenAiCompatibleOptions = {
  /** Provider label for logs/errors, e.g. "groq". Never the key. */
  label: string;
  /** API root; "/chat/completions" is appended. */
  baseUrl: string;
  apiKey: string;
  model: string;
  tokenParam?: 'max_completion_tokens' | 'max_tokens';
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Extra check before every request (custom URLs: refuse non-public hosts). */
  beforeRequest?: () => Promise<void>;
};

export const chatCompletionsUrl = (baseUrl: string) =>
  `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

/**
 * Enhancement through any OpenAI-style chat-completions API (Groq, OpenAI,
 * OpenRouter, Gemini's compatibility endpoint, or an admin-added one).
 * Provider error bodies are never surfaced: they can echo request content.
 */
export function createOpenAiCompatibleEnhancer(opts: OpenAiCompatibleOptions): Enhancer {
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 5000;
  const url = chatCompletionsUrl(opts.baseUrl);
  const { label } = opts;

  return async (text, style) => {
    const body: Record<string, unknown> = {
      model: opts.model,
      temperature: 0.2,
      [opts.tokenParam ?? 'max_tokens']: Math.min(4096, 256 + text.length * 2),
      messages: [
        { role: 'system', content: buildSystemPrompt(style) },
        { role: 'user', content: buildUserMessage(text) },
      ],
    };
    // gpt-oss models reason before answering; keep that minimal for latency.
    if (opts.model.includes('gpt-oss')) body.reasoning_effort = 'low';

    let res: Response;
    try {
      await opts.beforeRequest?.();
      res = await doFetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      throw new EnhanceError(
        name === 'TimeoutError' ? `${label} timeout` : `${label} network error`,
        true,
      );
    }

    if (!res.ok) {
      throw new EnhanceError(
        `${label} HTTP ${res.status}`,
        res.status === 429 || res.status >= 500,
      );
    }
    const json = (await res.json().catch(() => ({}))) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = json.choices?.[0]?.message?.content;
    const cleaned = typeof content === 'string' ? cleanModelOutput(content) : '';
    if (!cleaned) throw new EnhanceError(`${label} empty response`, true);
    return cleaned;
  };
}
