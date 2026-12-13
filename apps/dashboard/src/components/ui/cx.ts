/** Join class names, skipping anything that isn't a non-empty string. */
export const cx = (...parts: unknown[]) =>
  parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join(' ');
