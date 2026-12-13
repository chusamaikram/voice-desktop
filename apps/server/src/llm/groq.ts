import {
  buildSystemPrompt,
  buildUserMessage,
  cleanModelOutput,
  type EnhanceStyle,
} from './prompts.js';

// Docs (verified 2026-12-13):
//   https://console.groq.com/docs/api-reference#chat-create
//   https://console.groq.com/docs/models  (llama-3.x shut down 2026-08-16; gpt-oss-20b is the replacement)
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export type Enhancer = (text: string, style: EnhanceStyle) => Promise<string>;

export class EnhanceError extends Error {
  constructor(
    message: string,
    /** True for 429 / 5xx / timeout / network: a fallback provider may help. */
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export type GroqOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createGroqEnhancer(opts: GroqOptions): Enhancer {
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 5000;

  return async (text, style) => {
    const body: Record<string, unknown> = {
      model: opts.model,
      temperature: 0.2,
      max_completion_tokens: Math.min(4096, 256 + text.length * 2),
      messages: [
        { role: 'system', content: buildSystemPrompt(style) },
        { role: 'user', content: buildUserMessage(text) },
      ],
    };
    // gpt-oss models reason before answering; keep that minimal for latency.
    if (opts.model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';

    let res: Response;
    try {
      res = await doFetch(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      throw new EnhanceError(name === 'TimeoutError' ? 'groq timeout' : 'groq network error', true);
    }

    if (!res.ok) {
      // Never surface the provider's body: it can echo request content.
      throw new EnhanceError(`groq HTTP ${res.status}`, res.status === 429 || res.status >= 500);
    }

    const json = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.message?.content;
    const cleaned = typeof content === 'string' ? cleanModelOutput(content) : '';
    if (!cleaned) throw new EnhanceError('groq empty response', true);
    return cleaned;
  };
}
