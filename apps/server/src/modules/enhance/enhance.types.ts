import type { EnhanceStyle } from './prompts.js';

/** Rewrites a raw transcript in the given style. Implemented per provider. */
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
