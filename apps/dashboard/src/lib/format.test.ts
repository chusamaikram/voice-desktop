import { describe, expect, it } from 'vitest';
import { errorMessage, fillDays, formatDay, formatMinutes, formatPercent } from './format';

describe('dashboard formatting', () => {
  it('formats minutes', () => {
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(90_000)).toBe('1.5 min');
    expect(formatMinutes(60_000 * 1234)).toBe('1,234 min');
  });

  it('formats percentages', () => {
    expect(formatPercent(1, 0)).toBe('0%');
    expect(formatPercent(1, 40)).toBe('2.5%');
    expect(formatPercent(1, 2)).toBe('50%');
  });

  it('formats UTC days', () => {
    expect(formatDay('2026-12-14')).toBe('Dec 14');
  });

  it('zero-fills missing days, oldest first', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const rows = fillDays([{ day: '2026-12-13', v: 5 }], 3, (day) => ({ day, v: 0 }), now);
    expect(rows).toEqual([
      { day: '2026-12-12', v: 0 },
      { day: '2026-12-13', v: 5 },
      { day: '2026-12-14', v: 0 },
    ]);
  });

  it('maps error codes to safe text', () => {
    expect(errorMessage('forbidden')).toMatch(/not an admin/);
    expect(errorMessage('weird internal thing')).toBe('Something went wrong. Try again.');
  });
});
