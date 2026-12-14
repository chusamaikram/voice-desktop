import { describe, expect, it } from 'vitest';
import { formatElapsed, nextTabIndex, splitWords, wordDelay, wrapFocusIndex } from './logic';

describe('nextTabIndex', () => {
  it('moves right and wraps', () => {
    expect(nextTabIndex('ArrowRight', 0, 4)).toBe(1);
    expect(nextTabIndex('ArrowRight', 3, 4)).toBe(0);
  });
  it('moves left and wraps', () => {
    expect(nextTabIndex('ArrowLeft', 2, 4)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 0, 4)).toBe(3);
  });
  it('jumps with Home and End', () => {
    expect(nextTabIndex('Home', 2, 4)).toBe(0);
    expect(nextTabIndex('End', 0, 4)).toBe(3);
  });
  it('ignores other keys and empty lists', () => {
    expect(nextTabIndex('Enter', 1, 4)).toBeNull();
    expect(nextTabIndex('ArrowDown', 1, 4)).toBeNull();
    expect(nextTabIndex('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('splitWords', () => {
  it('collapses wrapped whitespace', () => {
    expect(splitWords('\n  Hi Sam,\n    quick   update ')).toEqual([
      'Hi',
      'Sam,',
      'quick',
      'update',
    ]);
  });
  it('returns nothing for blank text', () => {
    expect(splitWords('  \n ')).toEqual([]);
  });
});

describe('wordDelay', () => {
  it('pauses longer at sentence ends than at commas, and longer at commas than mid-sentence', () => {
    expect(wordDelay('ready.')).toBeGreaterThan(wordDelay('ready,'));
    expect(wordDelay('ready,')).toBeGreaterThan(wordDelay('ready'));
  });
  it('caps the length bonus', () => {
    expect(wordDelay('a'.repeat(40))).toBe(wordDelay('a'.repeat(12)));
  });
});

describe('formatElapsed', () => {
  it('formats m:ss', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(7_900)).toBe('0:07');
    expect(formatElapsed(65_000)).toBe('1:05');
  });
  it('clamps negatives', () => {
    expect(formatElapsed(-500)).toBe('0:00');
  });
});

describe('wrapFocusIndex', () => {
  it('wraps forwards and backwards', () => {
    expect(wrapFocusIndex(2, 3, false)).toBe(0);
    expect(wrapFocusIndex(0, 3, true)).toBe(2);
  });
  it('enters from outside the list', () => {
    expect(wrapFocusIndex(-1, 3, false)).toBe(0);
    expect(wrapFocusIndex(-1, 3, true)).toBe(2);
  });
  it('handles an empty list', () => {
    expect(wrapFocusIndex(0, 0, false)).toBe(-1);
  });
});
