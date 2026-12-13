const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  const e = email.trim();
  return e.length <= 254 && EMAIL_RE.test(e);
}

/** Keeps digits only; a valid one-time code is 6–10 digits. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10);
}

export const isValidCode = (code: string) => /^\d{6,10}$/.test(code);

/** Settings hold the dictation server URL (http(s) or ws(s)); REST calls need http(s). */
export function httpBase(serverUrl: string): string {
  return serverUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/^ws(s?):\/\//i, 'http$1://');
}

/** "12 of 30 min today" style numbers. Rounds used up, so 1 s shows as 1 min. */
export function minutes(ms: number, mode: 'used' | 'limit'): number {
  return mode === 'used' ? Math.ceil(ms / 60_000) : Math.floor(ms / 60_000);
}

export type Me = {
  id: string;
  email: string | null;
  plan: 'free' | 'pro';
  role: 'user' | 'admin';
  usage: { todayMs: number; dailyLimitMs: number };
};
