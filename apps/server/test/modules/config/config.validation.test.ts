import { describe, expect, it } from 'vitest';
import { fallbackConfig, type AppConfig } from '../../../src/modules/config/config.types.js';
import { applyConfigPatch, ConfigError } from '../../../src/modules/config/config.validation.js';
import { applyStartPolicy } from '../../../src/modules/stt/start-policy.js';

const base: AppConfig = fallbackConfig({ free: { dailyMinutes: 30 }, pro: { dailyMinutes: 600 } });

describe('applyConfigPatch', () => {
  it('applies valid changes and dedupes lists', () => {
    const c = applyConfigPatch(base, {
      freeDailyMinutes: 45,
      languages: ['en', 'ur', 'en'],
      enhanceStyles: ['email'],
      defaultStyle: 'email',
    });
    expect(c.limits.free.dailyMinutes).toBe(45);
    expect(c.limits.pro.dailyMinutes).toBe(600);
    expect(c.languages).toEqual(['en', 'ur']);
    expect(c.enhance).toEqual({ enabled: true, styles: ['email'] });
    expect(c.defaults.style).toBe('email');
  });

  it.each([
    [{}, 'No changes'],
    [{ freeDailyMinutes: 0 }, 'Free limit'],
    [{ proDailyMinutes: 1441 }, 'Pro limit'],
    [{ freeDailyMinutes: 1.5 }, 'Free limit'],
    [{ languages: [] }, 'at least one language'],
    [{ languages: ['en', 'xx-evil'] }, 'Unsupported language'],
    [{ enhanceStyles: ['shout'] }, 'Unknown enhancement style'],
    [{ enhanceStyles: [] }, 'at least one style'],
    [{ enhanceEnabled: false, defaultMode: 'enhanced' as const }, 'Default mode'],
    [{ languages: ['en'], defaultLanguage: 'multi' }, 'Default language must be enabled'],
    [{ enhanceStyles: ['email'], defaultStyle: 'casual' }, 'Default style must be enabled'],
  ])('rejects %j', (patch, message) => {
    expect(() => applyConfigPatch(base, patch)).toThrow(ConfigError);
    expect(() => applyConfigPatch(base, patch)).toThrow(message);
  });

  it('moves defaults into the enabled lists when an admin narrows them', () => {
    const c = applyConfigPatch(base, { languages: ['ur'], enhanceStyles: ['casual'] });
    expect(c.defaults.language).toBe('ur');
    expect(c.defaults.style).toBe('casual');
  });

  it('allows no styles when Enhanced mode is off', () => {
    const c = applyConfigPatch(base, { enhanceEnabled: false, enhanceStyles: [] });
    expect(c.enhance).toEqual({ enabled: false, styles: [] });
  });
});

describe('applyStartPolicy', () => {
  const start = { sampleRate: 16000, language: 'en', enhance: 'email' as const };

  it('passes an allowed start through', () => {
    expect(applyStartPolicy(start, base)).toEqual({ start });
  });
  it('refuses a disabled language', () => {
    expect(applyStartPolicy({ ...start, language: 'fr' }, base)).toHaveProperty('error');
  });
  it('downgrades to plain text when Enhanced mode is off', () => {
    const c = applyConfigPatch(base, { enhanceEnabled: false });
    const r = applyStartPolicy(start, c);
    expect(r).toMatchObject({ start: { enhance: null }, warning: expect.stringContaining('off') });
  });
  it('downgrades to plain text when the style is off', () => {
    const c = applyConfigPatch(base, { enhanceStyles: ['casual'] });
    expect(applyStartPolicy(start, c)).toMatchObject({ start: { enhance: null } });
  });
});
