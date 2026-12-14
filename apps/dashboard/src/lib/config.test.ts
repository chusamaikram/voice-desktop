import { describe, expect, it } from 'vitest';
import {
  describeChanges,
  diffConfig,
  draftProblem,
  toDraft,
  toggle,
  type AppConfig,
} from './config';

const saved: AppConfig = {
  limits: { free: { dailyMinutes: 30 }, pro: { dailyMinutes: 600 } },
  languages: ['en', 'multi'],
  enhance: { enabled: true, styles: ['natural', 'email'] },
  defaults: { mode: 'instant', style: 'natural', language: 'en' },
  updatedAt: null,
};
const langs = [
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'Urdu' },
  { code: 'multi', label: 'Auto-detect' },
];

describe('settings form helpers', () => {
  it('diffs only changed fields; list order does not count as a change', () => {
    const d = toDraft(saved);
    expect(diffConfig(d, { ...d, languages: ['multi', 'en'] })).toEqual({});
    expect(diffConfig(d, { ...d, freeDailyMinutes: 45, languages: ['en', 'ur'] })).toEqual({
      freeDailyMinutes: 45,
      languages: ['en', 'ur'],
    });
  });

  it('flags drafts the server would refuse', () => {
    const d = toDraft(saved);
    expect(draftProblem(d)).toBeNull();
    expect(draftProblem({ ...d, freeDailyMinutes: 0 })).toMatch(/Free limit/);
    expect(draftProblem({ ...d, proDailyMinutes: 1.5 })).toMatch(/Pro limit/);
    expect(draftProblem({ ...d, languages: [] })).toMatch(/at least one language/);
    expect(draftProblem({ ...d, languages: ['multi'] })).toMatch(/default language/);
    expect(draftProblem({ ...d, enhanceStyles: [] })).toMatch(/at least one style/);
    expect(draftProblem({ ...d, enhanceEnabled: false, defaultMode: 'enhanced' })).toMatch(
      /Enhanced/,
    );
    expect(draftProblem({ ...d, enhanceStyles: ['email'] })).toMatch(/default style/);
  });

  it('describes changes with language names', () => {
    expect(
      describeChanges(
        { languages: ['en', 'ur'], enhanceEnabled: false, proDailyMinutes: 120 },
        langs,
      ),
    ).toEqual(['Pro limit: 120 min/day', 'Languages: English, Urdu', 'Enhanced mode: off']);
  });

  it('toggles in a stable order', () => {
    const all = ['a', 'b', 'c'] as const;
    expect(toggle(['c'], 'a', all)).toEqual(['a', 'c']);
    expect(toggle(['a', 'c'], 'a', all)).toEqual(['c']);
  });
});
