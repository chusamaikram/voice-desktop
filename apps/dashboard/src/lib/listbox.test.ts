import { describe, expect, it } from 'vitest';
import {
  filterItems,
  firstEnabled,
  lastEnabled,
  moveIndex,
  placePopover,
  typeaheadIndex,
  type ListItem,
} from './listbox';

const list = (...labels: string[]): ListItem[] =>
  labels.map((l) => (l.startsWith('!') ? { label: l.slice(1), disabled: true } : { label: l }));

describe('first/last enabled', () => {
  it('skips disabled items at the edges', () => {
    const items = list('!A', 'B', 'C', '!D');
    expect(firstEnabled(items)).toBe(1);
    expect(lastEnabled(items)).toBe(2);
  });

  it('returns -1 for empty or all-disabled lists', () => {
    expect(firstEnabled([])).toBe(-1);
    expect(lastEnabled(list('!A', '!B'))).toBe(-1);
  });
});

describe('moveIndex', () => {
  const items = list('A', '!B', 'C', '!D');

  it('moves forward and back, skipping disabled items', () => {
    expect(moveIndex(items, 0, 1)).toBe(2);
    expect(moveIndex(items, 2, -1)).toBe(0);
  });

  it('stops at the ends instead of wrapping', () => {
    expect(moveIndex(items, 2, 1)).toBe(2);
    expect(moveIndex(items, 0, -1)).toBe(0);
  });

  it('starts from the edge when nothing is active', () => {
    expect(moveIndex(items, -1, 1)).toBe(0);
    expect(moveIndex(items, -1, -1)).toBe(2);
    expect(moveIndex(items, 99, 1)).toBe(0);
  });

  it('returns -1 when no item is enabled', () => {
    expect(moveIndex(list('!A'), -1, 1)).toBe(-1);
  });
});

describe('typeaheadIndex', () => {
  const items = list('Arabic', 'Bengali', '!Bulgarian', 'Burmese', 'Catalan', 'banana');

  it('finds the next item starting with the letters, case-insensitive', () => {
    expect(typeaheadIndex(items, 'c', 0)).toBe(4);
    expect(typeaheadIndex(items, 'BUR', 0)).toBe(3);
  });

  it('cycles through items when the same letter repeats, skipping disabled', () => {
    expect(typeaheadIndex(items, 'b', 0)).toBe(1);
    expect(typeaheadIndex(items, 'b', 1)).toBe(3);
    expect(typeaheadIndex(items, 'bb', 3)).toBe(5);
    expect(typeaheadIndex(items, 'bbb', 5)).toBe(1);
  });

  it('keeps the current item while a longer query still matches it', () => {
    expect(typeaheadIndex(items, 'be', 1)).toBe(1);
  });

  it('returns -1 when nothing matches', () => {
    expect(typeaheadIndex(items, 'z', 0)).toBe(-1);
    expect(typeaheadIndex(items, '', 0)).toBe(-1);
    expect(typeaheadIndex([], 'a', -1)).toBe(-1);
    expect(typeaheadIndex(items, 'bul', 0)).toBe(-1);
  });
});

describe('filterItems', () => {
  const items = [
    { label: 'English', code: 'en' },
    { label: 'Bengali', code: 'bn' },
    { label: 'Engish typo', code: 'xx' },
    { label: 'Greek', code: 'el' },
  ];

  it('returns everything for an empty query', () => {
    expect(filterItems(items, '  ')).toHaveLength(4);
  });

  it('puts prefix matches before substring matches', () => {
    expect(filterItems(items, 'eng').map((i) => i.code)).toEqual(['en', 'xx', 'bn']);
  });

  it('matches extra search text such as a code', () => {
    expect(filterItems(items, 'el', (i) => i.code).map((i) => i.code)).toEqual(['el']);
  });

  it('returns nothing when nothing matches', () => {
    expect(filterItems(items, 'zz')).toEqual([]);
  });
});

describe('placePopover', () => {
  it('opens below when the content fits', () => {
    expect(
      placePopover({
        triggerTop: 100,
        triggerBottom: 140,
        viewportHeight: 800,
        contentHeight: 200,
      }),
    ).toEqual({ side: 'bottom', maxHeight: 288 });
  });

  it('flips above when there is no room below and more room above', () => {
    const p = placePopover({
      triggerTop: 600,
      triggerBottom: 640,
      viewportHeight: 700,
      contentHeight: 200,
    });
    expect(p.side).toBe('top');
    expect(p.maxHeight).toBe(288);
  });

  it('stays below, shrunk, when above has even less room', () => {
    const p = placePopover({
      triggerTop: 50,
      triggerBottom: 90,
      viewportHeight: 300,
      contentHeight: 400,
    });
    expect(p).toEqual({ side: 'bottom', maxHeight: 300 - 90 - 6 - 8 });
  });

  it('caps the height at what fits above', () => {
    const p = placePopover({
      triggerTop: 150,
      triggerBottom: 190,
      viewportHeight: 220,
      contentHeight: 400,
    });
    expect(p).toEqual({ side: 'top', maxHeight: 150 - 6 - 8 });
  });
});
