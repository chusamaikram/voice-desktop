/** Audio milliseconds as minutes, one decimal under 10 min. */
export function formatMinutes(ms: number): string {
  const min = ms / 60_000;
  if (min === 0) return '0 min';
  if (min < 10) return `${min.toFixed(1)} min`;
  return `${Math.round(min).toLocaleString('en-US')} min`;
}

export const formatCount = (n: number) => n.toLocaleString('en-US');

export function formatPercent(part: number, whole: number): string {
  if (whole <= 0) return '0%';
  return `${((part / whole) * 100).toFixed(part / whole < 0.1 ? 1 : 0)}%`;
}

/** "2026-12-14" -> "Dec 14" (dates are UTC days). */
export function formatDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** Every UTC day in the last `days`, oldest first, with zero-filled gaps. */
export function fillDays<T extends { day: string }>(
  rows: T[],
  days: number,
  empty: (day: string) => T,
  now = Date.now(),
): T[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: T[] = [];
  const today = new Date(now);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i),
    );
    const key = d.toISOString().slice(0, 10);
    out.push(byDay.get(key) ?? empty(key));
  }
  return out;
}

/** Friendly text for server error codes. Never shows raw internals. */
export function errorMessage(code: string): string {
  switch (code) {
    case 'unauthorized':
      return 'Your session expired. Sign in again.';
    case 'forbidden':
      return 'This account is not an admin.';
    case 'not_found':
      return 'Not found.';
    case 'cannot_disable_self':
      return 'You can’t disable your own account.';
    case 'rate_limited':
      return 'Too many requests. Wait a moment.';
    case 'invalid_config':
      return 'The server refused those settings.';
    case 'encryption_unavailable':
      return 'The server can’t store keys yet. Set PROVIDER_KEYS_SECRET on the server.';
    case 'network':
      return 'Can’t reach the server. Check your connection.';
    default:
      return 'Something went wrong. Try again.';
  }
}

/** "26–50 of 340" for one page of a result set. */
export function formatPageRange(page: number, limit: number, total: number): string {
  if (total <= 0) return '0 results';
  const from = Math.min(total, (page - 1) * limit + 1);
  const to = Math.min(total, page * limit);
  return `${formatCount(from)}–${formatCount(to)} of ${formatCount(total)}`;
}

/** Date and time in the admin's locale, e.g. "Dec 14, 2026, 3:04 PM". */
export function formatDateTime(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}
