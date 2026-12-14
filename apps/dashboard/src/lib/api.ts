import type { AdminConfig, ConfigPatch } from './config';
import { errorMessage } from './format';
import type {
  ProviderSettings,
  ProvidersPatch,
  ProviderTest,
  ProviderTestResult,
} from './providers';
import { supabase } from './supabase';

const BASE = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Server-written hint for the admin, e.g. why settings were refused. */
    readonly detail?: string,
  ) {
    super(code);
  }
}

export type Plan = 'free' | 'pro';
export type Profile = {
  id: string;
  email: string | null;
  plan: Plan;
  disabled: boolean;
  createdAt: string;
};
export type DailyUsage = { day: string; audioMs: number; sessions: number; outputChars: number };
export type DayTotals = { audioMs: number; sessions: number; activeUsers: number; errors: number };
export type Summary = { today: DayTotals; daily: (DayTotals & { day: string })[] };
export type UserStats = {
  total: number;
  byPlan: { free: number; pro: number };
  disabled: number;
  signups: { day: string; count: number }[];
};
export type UserPage = { items: Profile[]; total: number; page: number; limit: number };
export type UserDetail = {
  profile: Profile;
  usage: { todayMs: number; dailyLimitMs: number; days: DailyUsage[] };
};

/** Authenticated call to the Voice server with the current access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, 'unauthorized');
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
    throw new ApiError(res.status, body.error ?? 'error', body.detail);
  }
  return (await res.json()) as T;
}

export const adminApi = {
  config: () => api<AdminConfig>('/v1/admin/config'),
  updateConfig: (patch: ConfigPatch) =>
    api<AdminConfig>('/v1/admin/config', { method: 'PATCH', body: JSON.stringify(patch) }),
  userStats: (days = 30) => api<UserStats>(`/v1/admin/users/stats?days=${days}`),
  providers: () => api<ProviderSettings>('/v1/admin/providers'),
  updateProviders: (patch: ProvidersPatch) =>
    api<ProviderSettings>('/v1/admin/providers', { method: 'PATCH', body: JSON.stringify(patch) }),
  testProvider: (body: ProviderTest) =>
    api<ProviderTestResult>('/v1/admin/providers/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  summary: (days = 14) => api<Summary>(`/v1/admin/usage/summary?days=${days}`),
  users: (q: { page: number; limit: number; search: string }) => {
    const p = new URLSearchParams({ page: String(q.page), limit: String(q.limit) });
    if (q.search.trim()) p.set('search', q.search.trim());
    return api<UserPage>(`/v1/admin/users?${p.toString()}`);
  },
  user: (id: string) => api<UserDetail>(`/v1/admin/users/${encodeURIComponent(id)}`),
  updateUser: (id: string, patch: { plan?: Plan; disabled?: boolean }) =>
    api<Profile>(`/v1/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
};

/** Safe text for any thrown error: the server's detail on a 400, else a mapped message. */
export function apiErrorText(e: unknown): string {
  if (e instanceof ApiError) return (e.status === 400 && e.detail) || errorMessage(e.code);
  return errorMessage('error');
}
