import { describe, expect, it } from 'vitest';
import type { Settings } from '../types';
import { resetTime, resolvePrefs, samePrefs, type RemoteConfig } from './prefs';

const config: RemoteConfig = {
  languages: [
    { code: 'en', label: 'English' },
    { code: 'ur', label: 'Urdu' },
  ],
  enhance: { enabled: true, styles: ['natural', 'email'] },
  defaults: { mode: 'enhanced', style: 'email', language: 'ur' },
  dailyLimitMs: 1_800_000,
};
const settings: Settings = {
  shortcut: 'CommandOrControl+Shift+Space',
  mode: 'instant',
  style: 'natural',
  language: 'en',
  customized: true,
};

describe('resolvePrefs', () => {
  it('gives a new user the admin defaults, silently', () => {
    expect(resolvePrefs({ ...settings, customized: false }, config)).toEqual({
      prefs: { mode: 'enhanced', style: 'email', language: 'ur' },
      notes: [],
    });
  });

  it('keeps a customized choice that is still allowed', () => {
    const r = resolvePrefs(settings, config);
    expect(samePrefs(r.prefs, settings)).toBe(true);
    expect(r.notes).toEqual([]);
  });

  it('falls back to the default language with a note', () => {
    const r = resolvePrefs({ ...settings, language: 'fr' }, config);
    expect(r.prefs.language).toBe('ur');
    expect(r.notes).toEqual(['fr was turned off, so Voice switched to Urdu.']);
  });

  it('switches to Instant when Enhanced mode is off', () => {
    const off = { ...config, enhance: { enabled: false, styles: [] } };
    const r = resolvePrefs({ ...settings, mode: 'enhanced' }, off);
    expect(r.prefs.mode).toBe('instant');
    expect(r.notes[0]).toMatch(/Instant/);
    expect(resolvePrefs({ ...settings, customized: false }, off).prefs.mode).toBe('instant');
  });

  it('replaces a disabled style; notes it only in Enhanced mode', () => {
    const r = resolvePrefs({ ...settings, mode: 'enhanced', style: 'casual' }, config);
    expect(r.prefs.style).toBe('email');
    expect(r.notes).toHaveLength(1);
    expect(resolvePrefs({ ...settings, style: 'casual' }, config).notes).toEqual([]);
  });
});

it('shows the daily reset as local time', () => {
  expect(resetTime(Date.parse('2026-12-14T09:00:00Z'), 'en-US')).toMatch(/\d{1,2}:00/);
});
