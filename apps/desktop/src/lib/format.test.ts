import { describe, expect, it } from 'vitest';
import type { ResultPayload } from '../types';
import { formatElapsed, HISTORY_LIMIT, isBusy, isCapturing, pushHistory, tail } from './format';

const item = (text: string): ResultPayload => ({
  text,
  raw: text,
  enhanced: false,
  warning: null,
  inserted: true,
});

describe('format helpers', () => {
  it('formats elapsed time', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(9_999)).toBe('0:09');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(-5)).toBe('0:00');
  });

  it('classifies phases', () => {
    expect(isBusy('recording')).toBe(true);
    expect(isBusy('idle')).toBe(false);
    expect(isBusy('error')).toBe(false);
    expect(isCapturing('connecting')).toBe(true);
    expect(isCapturing('finalizing')).toBe(false);
  });

  it('keeps the tail of long text', () => {
    expect(tail('short', 10)).toBe('short');
    const t = tail('one two three four five', 10);
    expect(t.startsWith('…')).toBe(true);
    expect(t.endsWith('five')).toBe(true);
    expect(t.length).toBeLessThanOrEqual(10);
  });

  it('bounds history newest-first', () => {
    let h: ResultPayload[] = [];
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = pushHistory(h, item(String(i)));
    expect(h).toHaveLength(HISTORY_LIMIT);
    expect(h[0]?.text).toBe(String(HISTORY_LIMIT + 4));
  });
});
