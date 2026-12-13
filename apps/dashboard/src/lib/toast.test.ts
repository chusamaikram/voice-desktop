import { describe, expect, it } from 'vitest';
import { MAX_TOASTS, toastDuration, toastReducer, type Toast } from './toast';

const t = (id: number, title = `t${id}`, kind: Toast['kind'] = 'info'): Toast => ({
  id,
  kind,
  title,
});

describe('toast queue', () => {
  it('adds, dismisses and clears', () => {
    let s = toastReducer([], { type: 'add', toast: t(1) });
    s = toastReducer(s, { type: 'add', toast: t(2) });
    expect(s.map((x) => x.id)).toEqual([1, 2]);
    s = toastReducer(s, { type: 'dismiss', id: 1 });
    expect(s.map((x) => x.id)).toEqual([2]);
    expect(toastReducer(s, { type: 'dismiss', id: 99 })).toEqual(s);
    expect(toastReducer(s, { type: 'clear' })).toEqual([]);
  });

  it('drops the oldest past the cap', () => {
    let s: Toast[] = [];
    for (let i = 1; i <= MAX_TOASTS + 2; i++) s = toastReducer(s, { type: 'add', toast: t(i) });
    expect(s).toHaveLength(MAX_TOASTS);
    expect(s[0]?.id).toBe(3);
  });

  it('replaces a repeated message instead of stacking it', () => {
    let s = toastReducer([], { type: 'add', toast: t(1, 'Saved', 'success') });
    s = toastReducer(s, { type: 'add', toast: t(2, 'Other') });
    s = toastReducer(s, { type: 'add', toast: t(3, 'Saved', 'success') });
    expect(s.map((x) => x.id)).toEqual([2, 3]);
    // Same title, different kind: both stay.
    s = toastReducer(s, { type: 'add', toast: t(4, 'Saved', 'error') });
    expect(s).toHaveLength(3);
  });

  it('keeps errors on screen longer', () => {
    expect(toastDuration('error')).toBeGreaterThan(toastDuration('success'));
    expect(toastDuration('info')).toBe(toastDuration('success'));
  });
});
