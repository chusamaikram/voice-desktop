import { describe, expect, it } from 'vitest';
import { parseStart } from '../../../src/modules/stt/stt.session.js';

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
