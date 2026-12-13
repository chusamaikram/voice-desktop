/** Client-side checks for quick feedback. The server re-validates everything. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailProblem(raw: string): string | null {
  const email = raw.trim();
  if (!email) return 'Enter your email address.';
  if (email.length > 254 || !EMAIL.test(email)) return 'Enter a valid email address.';
  return null;
}

/** Keep digits only, at most 10 (Supabase codes are 6–10 digits). */
export const normalizeCode = (raw: string) => raw.replace(/\D/g, '').slice(0, 10);

export function codeProblem(raw: string): string | null {
  const code = normalizeCode(raw);
  if (!code) return 'Enter the code from the email.';
  if (code.length < 6) return 'The code has at least 6 digits.';
  return null;
}

/** Daily minutes: whole number, 1–1440. */
export function minutesProblem(n: number, label: string): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 1440) return `${label} limit must be 1–1440 minutes.`;
  return null;
}

/** An absolute https:// URL with a host, no credentials. */
export function httpsUrlProblem(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Enter the base URL.';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Enter a full URL, like https://api.example.com/v1.';
  }
  if (url.protocol !== 'https:') return 'The URL must start with https://.';
  if (!url.hostname) return 'The URL needs a host name.';
  if (url.username || url.password) return 'Don’t put credentials in the URL.';
  return null;
}

/** Seconds left in a cooldown that started at `startedAt` (ms), never negative. */
export function cooldownLeft(startedAt: number | null, now: number, seconds = 60): number {
  if (startedAt === null) return 0;
  return Math.max(0, Math.ceil((startedAt + seconds * 1000 - now) / 1000));
}
