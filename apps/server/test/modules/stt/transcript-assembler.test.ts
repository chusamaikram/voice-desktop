import { describe, expect, it } from 'vitest';
import { TranscriptAssembler } from '../../../src/modules/stt/transcript-assembler.js';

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
