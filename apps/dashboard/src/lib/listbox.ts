/**
 * Pure helpers behind the custom Select and Combobox: moving the active
 * option, type-ahead, filtering and popover placement. Kept free of the DOM
 * so they can be tested on their own.
 */

export type ListItem = { label: string; disabled?: boolean | undefined };

const enabled = (items: readonly ListItem[], i: number) => {
  const item = items[i];
  return item !== undefined && !item.disabled;
};

/** First enabled index, or -1 when every item is disabled (or the list is empty). */
export function firstEnabled(items: readonly ListItem[]): number {
  for (let i = 0; i < items.length; i++) if (enabled(items, i)) return i;
  return -1;
}

/** Last enabled index, or -1. */
export function lastEnabled(items: readonly ListItem[]): number {
  for (let i = items.length - 1; i >= 0; i--) if (enabled(items, i)) return i;
  return -1;
}

/**
 * The next enabled index from `from` in direction `step`, skipping disabled
 * items. Stops at the ends (no wrap), like a native listbox; when there is
 * nothing further it returns `from`. With `from` = -1 it starts from the edge.
 */
export function moveIndex(items: readonly ListItem[], from: number, step: 1 | -1): number {
  if (from < 0 || from >= items.length) {
    return step === 1 ? firstEnabled(items) : lastEnabled(items);
  }
  for (let i = from + step; i >= 0 && i < items.length; i += step) {
    if (enabled(items, i)) return i;
  }
  return from;
}

/**
 * Type-ahead: the enabled item whose label starts with `query`, searching
 * after `from` and wrapping. Repeating one letter ("aaa") cycles through the
 * items starting with that letter. Returns -1 when nothing matches.
 */
export function typeaheadIndex(items: readonly ListItem[], query: string, from: number): number {
  const q = query.toLocaleLowerCase();
  if (!q || items.length === 0) return -1;
  const sameChar = [...q].every((c) => c === q[0]);
  const needle = sameChar ? (q[0] as string) : q;
  // A fresh single key (or a repeated one) moves past the current item; a
  // longer query keeps the current item if it still matches.
  const start = sameChar ? from + 1 : Math.max(from, 0);
  const n = items.length;
  for (let k = 0; k < n; k++) {
    const i = (((start + k) % n) + n) % n;
    const item = items[i];
    if (item && !item.disabled && item.label.toLocaleLowerCase().startsWith(needle)) return i;
  }
  return -1;
}

/**
 * Items whose label (or extra search text) contains `query`, case-insensitive.
 * Prefix matches come first; order within each group is kept.
 */
export function filterItems<T extends ListItem>(
  items: readonly T[],
  query: string,
  extra: (item: T) => string = () => '',
): T[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [...items];
  const prefix: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    const label = item.label.toLocaleLowerCase();
    if (label.startsWith(q)) prefix.push(item);
    else if (label.includes(q) || extra(item).toLocaleLowerCase().includes(q)) rest.push(item);
  }
  return [...prefix, ...rest];
}

/**
 * Where a popover goes: below the trigger unless it doesn't fit there and
 * there is more room above. `maxHeight` is what fits on the chosen side,
 * capped at `preferred`.
 */
export function placePopover({
  triggerTop,
  triggerBottom,
  viewportHeight,
  contentHeight,
  preferred = 288,
  gap = 6,
  margin = 8,
}: {
  triggerTop: number;
  triggerBottom: number;
  viewportHeight: number;
  contentHeight: number;
  preferred?: number;
  gap?: number;
  margin?: number;
}): { side: 'bottom' | 'top'; maxHeight: number } {
  const below = Math.max(0, viewportHeight - triggerBottom - gap - margin);
  const above = Math.max(0, triggerTop - gap - margin);
  const wanted = Math.min(contentHeight, preferred);
  const side = wanted > below && above > below ? 'top' : 'bottom';
  return { side, maxHeight: Math.min(preferred, side === 'top' ? above : below) };
}
