import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createKeyCipher, KeySecretError } from '../../../src/modules/providers/key-cipher.js';

const secret = randomBytes(32).toString('base64');
const fakeKey = 'synthetic-test-key-0000abcd';

describe('key cipher', () => {
  it('round-trips and keeps only last4 in clear', () => {
    const c = createKeyCipher(secret);
    const enc = c.encrypt('groq', fakeKey);
    expect(enc.last4).toBe('abcd');
    expect(JSON.stringify(enc)).not.toContain(fakeKey);
    expect(c.decrypt('groq', enc)).toBe(fakeKey);
  });

  it('uses a fresh IV each time', () => {
    const c = createKeyCipher(secret);
    expect(c.encrypt('groq', fakeKey).ciphertext).not.toBe(c.encrypt('groq', fakeKey).ciphertext);
  });

  it('fails on tampering, a different provider, or another secret', () => {
    const c = createKeyCipher(secret);
    const enc = c.encrypt('groq', fakeKey);
    const flipped = Buffer.from(enc.ciphertext, 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(() => c.decrypt('groq', { ...enc, ciphertext: flipped.toString('base64') })).toThrow();
    expect(() => c.decrypt('groq', { ...enc, tag: Buffer.alloc(16).toString('base64') })).toThrow();
    expect(() => c.decrypt('openai', enc)).toThrow();
    expect(() =>
      createKeyCipher(randomBytes(32).toString('base64')).decrypt('groq', enc),
    ).toThrow();
  });

  it('refuses a secret that is not 32 bytes', () => {
    expect(() => createKeyCipher(randomBytes(16).toString('base64'))).toThrow(KeySecretError);
  });
});
