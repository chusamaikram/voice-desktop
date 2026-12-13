import { describe, expect, it } from 'vitest';
import {
  buildSystemPrompt,
  buildUserMessage,
  cleanModelOutput,
} from '../../../src/modules/enhance/prompts.js';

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
