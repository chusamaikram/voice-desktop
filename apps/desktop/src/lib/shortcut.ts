/** The parts of a KeyboardEvent we need (easy to fake in tests). */
export type KeyInput = {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
};

export type Capture =
  | { kind: 'partial'; display: string } // only modifiers held so far
  | { kind: 'cancel' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'ok'; accel: string };

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

/** Everyday app shortcuts we refuse to take over. */
const RESERVED = new Set([
  'CommandOrControl+KeyC',
  'CommandOrControl+KeyV',
  'CommandOrControl+KeyX',
  'CommandOrControl+KeyZ',
  'CommandOrControl+KeyY',
  'CommandOrControl+KeyA',
  'CommandOrControl+KeyS',
  'CommandOrControl+KeyF',
  'CommandOrControl+KeyW',
  'CommandOrControl+KeyT',
  'CommandOrControl+KeyN',
  'Alt+F4',
  'Alt+Tab',
]);

function modifiers(e: KeyInput): string[] {
  const m: string[] = [];
  if (e.ctrlKey) m.push('CommandOrControl');
  if (e.altKey) m.push('Alt');
  if (e.shiftKey) m.push('Shift');
  if (e.metaKey) m.push('Super');
  return m;
}

/**
 * Turns a key press into a Tauri accelerator such as
 * "CommandOrControl+Shift+Space". Key names are W3C `code` values
 * (layout-independent), which the global-shortcut plugin accepts.
 */
export function captureShortcut(e: KeyInput): Capture {
  const mods = modifiers(e);
  if (MODIFIER_CODES.has(e.code)) {
    return { kind: 'partial', display: prettyShortcut(mods.join('+')) };
  }
  if (e.code === 'Escape' && mods.length === 0) return { kind: 'cancel' };
  if (!e.code || e.code === 'Unidentified') {
    return { kind: 'invalid', reason: 'That key can’t be used.' };
  }
  const isFunctionKey = /^F([1-9]|1\d|2[0-4])$/.test(e.code);
  if (mods.length === 0 && !isFunctionKey) {
    return { kind: 'invalid', reason: 'Add Ctrl, Alt or Shift (or use an F-key).' };
  }
  if (mods.length === 1 && mods[0] === 'Shift' && !isFunctionKey) {
    return { kind: 'invalid', reason: 'Shift alone would block typing capitals. Add Ctrl or Alt.' };
  }
  const accel = [...mods, e.code].join('+');
  if (RESERVED.has(accel)) {
    return { kind: 'invalid', reason: 'That’s a common app shortcut. Pick another.' };
  }
  return { kind: 'ok', accel };
}

/** "CommandOrControl+Shift+KeyA" -> "Ctrl + Shift + A" for display. */
export function prettyShortcut(accel: string): string {
  if (!accel) return '';
  return accel
    .split('+')
    .map((p) => {
      if (p === 'CommandOrControl' || p === 'CmdOrCtrl' || p === 'Control') return 'Ctrl';
      if (p === 'Super' || p === 'Meta') return 'Win';
      if (/^Key[A-Z]$/.test(p)) return p.slice(3);
      if (/^Digit\d$/.test(p)) return p.slice(5);
      if (p.startsWith('Arrow')) return p.slice(5);
      return p;
    })
    .join(' + ');
}
