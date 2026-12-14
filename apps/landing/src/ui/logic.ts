/** Pure helpers used by the page scripts. No DOM access, so they are unit-tested. */

/** Roving focus for a horizontal tablist (WAI-ARIA APG). Null when the key is not handled. */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Words of a paragraph, whitespace collapsed (HTML source may be wrapped). */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Pause before a word appears: longer words and sentence ends take a little longer. */
export function wordDelay(word: string): number {
  const base = 110 + Math.min(word.length, 12) * 16;
  if (/[.?!]$/.test(word)) return base + 320;
  if (/[,:;]$/.test(word)) return base + 160;
  return base;
}

/** m:ss, like the desktop pill's elapsed timer. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Elements to cycle through with Tab inside an open dialog-like menu. */
export function wrapFocusIndex(current: number, count: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return backwards ? count - 1 : 0;
  return backwards ? (current - 1 + count) % count : (current + 1) % count;
}
