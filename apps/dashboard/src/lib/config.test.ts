import { describe, expect, it } from 'vitest';
import {
  blockNotes,
  blockPatch,
  blockProblem,
  describeChanges,
  diffConfig,
  draftProblem,
  rebaseDraft,
  sideChanges,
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

describe('block-wise saving', () => {
  const d = toDraft(saved);

  it('patches only the block’s own fields', () => {
    const draft = { ...d, freeDailyMinutes: 45, languages: ['en'], defaultStyle: 'email' as const };
    expect(blockPatch(d, draft, 'limits')).toEqual({ freeDailyMinutes: 45 });
    expect(blockPatch(d, draft, 'languages')).toEqual({ languages: ['en'] });
    expect(blockPatch(d, draft, 'enhance')).toEqual({});
    expect(blockPatch(d, draft, 'defaults')).toEqual({ defaultStyle: 'email' });
  });

  it('validates each block against the saved state of the others', () => {
    expect(blockProblem('limits', { ...d, proDailyMinutes: 0 }, d)).toMatch(/Pro limit/);
    expect(blockProblem('limits', d, d)).toBeNull();
    expect(blockProblem('languages', { ...d, languages: [] }, d)).toMatch(/at least one/);
    // Removing the default language is fine here: the server moves the default.
    expect(blockProblem('languages', { ...d, languages: ['multi'] }, d)).toBeNull();
    expect(blockProblem('enhance', { ...d, enhanceStyles: [] }, d)).toMatch(/at least one style/);
    expect(
      blockProblem('enhance', { ...d, enhanceEnabled: false, enhanceStyles: [] }, d),
    ).toBeNull();
    expect(blockProblem('defaults', { ...d, defaultLanguage: 'ur' }, d)).toMatch(/language/);
    expect(blockProblem('defaults', { ...d, defaultStyle: 'casual' }, d)).toMatch(/style/);
    expect(
      blockProblem('defaults', { ...d, defaultMode: 'enhanced' }, { ...d, enhanceEnabled: false }),
    ).toMatch(/Enhanced/);
    expect(blockProblem('defaults', { ...d, defaultMode: 'enhanced' }, d)).toBeNull();
  });

  it('warns when saving will move a default', () => {
    expect(blockNotes('languages', { ...d, languages: ['multi'] }, d, langs)[0]).toMatch(/English/);
    expect(blockNotes('languages', { ...d, languages: ['en'] }, d, langs)).toEqual([]);
    const enhancedDefault = { ...d, defaultMode: 'enhanced' as const };
    expect(
      blockNotes(
        'enhance',
        { ...enhancedDefault, enhanceEnabled: false },
        enhancedDefault,
        langs,
      )[0],
    ).toMatch(/Instant/);
    expect(blockNotes('enhance', { ...d, enhanceStyles: ['email'] }, d, langs)[0]).toMatch(
      /natural/,
    );
    expect(blockNotes('limits', d, d, langs)).toEqual([]);
  });

  it('rebases: takes the saved block and untouched fields, keeps other edits', () => {
    const draft = { ...d, freeDailyMinutes: 45, languages: ['en', 'ur'] };
    // Server accepted the languages block and moved nothing else.
    const after = { ...d, languages: ['en', 'ur'] };
    expect(rebaseDraft(d, after, draft, 'languages')).toEqual({ ...after, freeDailyMinutes: 45 });
    // Server moved the default language while saving languages; untouched field follows.
    const moved = { ...d, languages: ['multi'], defaultLanguage: 'multi' };
    const r = rebaseDraft(d, moved, { ...d, languages: ['multi'] }, 'languages');
    expect(r.defaultLanguage).toBe('multi');
  });

  it('reports what the server changed outside the saved block', () => {
    const moved = { ...d, languages: ['multi'], defaultLanguage: 'multi' };
    expect(sideChanges(d, moved, 'languages')).toEqual({ defaultLanguage: 'multi' });
    expect(sideChanges(d, { ...d, freeDailyMinutes: 10 }, 'limits')).toEqual({});
  });
});
