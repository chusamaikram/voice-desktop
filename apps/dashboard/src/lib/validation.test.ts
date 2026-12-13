import { describe, expect, it } from 'vitest';
import {
  codeProblem,
  cooldownLeft,
  emailProblem,
  httpsUrlProblem,
  minutesProblem,
  normalizeCode,
} from './validation';

describe('sign-in validation', () => {
  it('checks email format', () => {
    expect(emailProblem('')).toMatch(/Enter your email/);
    expect(emailProblem('   ')).toMatch(/Enter your email/);
    expect(emailProblem('admin')).toMatch(/valid/);
    expect(emailProblem('admin@local')).toMatch(/valid/);
    expect(emailProblem('a b@example.com')).toMatch(/valid/);
    expect(emailProblem(`${'a'.repeat(250)}@example.com`)).toMatch(/valid/);
    expect(emailProblem(' admin@example.com ')).toBeNull();
  });

  it('keeps only up to 10 digits of a code', () => {
    expect(normalizeCode('12 34-56')).toBe('123456');
    expect(normalizeCode('12345678901234')).toBe('1234567890');
  });

  it('requires 6–10 digits', () => {
    expect(codeProblem('')).toMatch(/Enter the code/);
    expect(codeProblem('abc')).toMatch(/Enter the code/);
    expect(codeProblem('12345')).toMatch(/at least 6/);
    expect(codeProblem('123456')).toBeNull();
    expect(codeProblem('1234567890')).toBeNull();
  });

  it('counts down a resend cooldown', () => {
    expect(cooldownLeft(null, 1000)).toBe(0);
    expect(cooldownLeft(0, 0)).toBe(60);
    expect(cooldownLeft(0, 59_001)).toBe(1);
    expect(cooldownLeft(0, 60_000)).toBe(0);
    expect(cooldownLeft(0, 90_000)).toBe(0);
    expect(cooldownLeft(0, 5_000, 30)).toBe(25);
  });
});

describe('settings validation', () => {
  it('accepts whole minutes from 1 to 1440', () => {
    expect(minutesProblem(1, 'Free')).toBeNull();
    expect(minutesProblem(1440, 'Free')).toBeNull();
    expect(minutesProblem(0, 'Free')).toMatch(/Free limit/);
    expect(minutesProblem(1441, 'Pro')).toMatch(/Pro limit/);
    expect(minutesProblem(2.5, 'Pro')).toMatch(/Pro limit/);
    expect(minutesProblem(Number.NaN, 'Pro')).toMatch(/Pro limit/);
  });

  it('requires an https base URL without credentials', () => {
    expect(httpsUrlProblem('')).toMatch(/Enter the base URL/);
    expect(httpsUrlProblem('api.example.com')).toMatch(/full URL/);
    expect(httpsUrlProblem('http://api.example.com/v1')).toMatch(/https/);
    expect(httpsUrlProblem('ftp://api.example.com')).toMatch(/https/);
    expect(httpsUrlProblem('https://user:pw@api.example.com')).toMatch(/credentials/);
    expect(httpsUrlProblem(' https://api.example.com/v1 ')).toBeNull();
  });
});
