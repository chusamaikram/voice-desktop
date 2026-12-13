import { describe, expect, it } from 'vitest';
import { captureShortcut, prettyShortcut, type KeyInput } from './shortcut';

const key = (code: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('captureShortcut', () => {
  it('builds accelerators from modifiers + key', () => {
    expect(captureShortcut(key('Space', { ctrlKey: true, shiftKey: true }))).toEqual({
      kind: 'ok',
      accel: 'CommandOrControl+Shift+Space',
    });
    expect(captureShortcut(key('KeyD', { altKey: true }))).toEqual({
      kind: 'ok',
      accel: 'Alt+KeyD',
    });
  });

  it('allows a bare function key', () => {
    expect(captureShortcut(key('F9'))).toEqual({ kind: 'ok', accel: 'F9' });
  });

  it('shows modifiers while they are held', () => {
    expect(captureShortcut(key('ControlLeft', { ctrlKey: true }))).toEqual({
      kind: 'partial',
      display: 'Ctrl',
    });
  });

  it('Escape cancels', () => {
    expect(captureShortcut(key('Escape')).kind).toBe('cancel');
  });

  it('rejects keys that would break normal typing', () => {
    expect(captureShortcut(key('KeyA')).kind).toBe('invalid');
    expect(captureShortcut(key('KeyA', { shiftKey: true })).kind).toBe('invalid');
    expect(captureShortcut(key('Unidentified', { ctrlKey: true })).kind).toBe('invalid');
  });

  it('rejects common app shortcuts', () => {
    expect(captureShortcut(key('KeyC', { ctrlKey: true })).kind).toBe('invalid');
    expect(captureShortcut(key('F4', { altKey: true })).kind).toBe('invalid');
    // but allows them with an extra modifier
    expect(captureShortcut(key('KeyC', { ctrlKey: true, altKey: true })).kind).toBe('ok');
  });
});

describe('prettyShortcut', () => {
  it('formats accelerator parts for people', () => {
    expect(prettyShortcut('CommandOrControl+Shift+Space')).toBe('Ctrl + Shift + Space');
    expect(prettyShortcut('Alt+KeyD')).toBe('Alt + D');
    expect(prettyShortcut('Super+Digit1')).toBe('Win + 1');
    expect(prettyShortcut('Control+ArrowUp')).toBe('Ctrl + Up');
    expect(prettyShortcut('')).toBe('');
  });
});
