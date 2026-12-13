import { describe, expect, it } from 'vitest';
import { httpBase, isValidCode, isValidEmail, minutes, normalizeCode } from './auth';

describe('auth helpers', () => {
  it('validates emails', () => {
    expect(isValidEmail(' person@example.test ')).toBe(true);
    for (const bad of ['', 'a@b', 'no-at.example', 'a @b.co', `${'x'.repeat(250)}@b.co`]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it('normalises and validates one-time codes', () => {
    expect(normalizeCode(' 123-456 ')).toBe('123456');
    expect(normalizeCode('1'.repeat(20))).toHaveLength(10);
    expect(isValidCode('123456')).toBe(true);
    expect(isValidCode('12345')).toBe(false);
    expect(isValidCode('12345a')).toBe(false);
  });

  it('turns the dictation URL into an API base', () => {
    expect(httpBase('wss://voice.example.test/')).toBe('https://voice.example.test');
    expect(httpBase('ws://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(httpBase('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
  });

  it('rounds usage minutes in the user’s favour', () => {
    expect(minutes(1_000, 'used')).toBe(1);
    expect(minutes(0, 'used')).toBe(0);
    expect(minutes(1_799_999, 'limit')).toBe(29);
  });
});
