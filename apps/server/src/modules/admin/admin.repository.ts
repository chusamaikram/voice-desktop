import type { SupabaseClient } from '@supabase/supabase-js';
import type { Plan } from '../auth/auth.types.js';
import {
  PROFILE_COLUMNS,
  RepositoryError,
  toProfile,
  type Profile,
} from '../users/users.repository.js';

export type UserPatch = { plan?: Plan; disabled?: boolean };
export type UserPage = { items: Profile[]; total: number };
export type DailySummary = {
  day: string;
  audioMs: number;
  sessions: number;
  activeUsers: number;
  errors: number;
};

/** Cross-user reads/writes. Only reachable through admin-only routes. */
export interface AdminRepository {
  listUsers(q: { search: string | null; offset: number; limit: number }): Promise<UserPage>;
  updateUser(id: string, patch: UserPatch): Promise<Profile | null>;
  usageDaily(days: number): Promise<DailySummary[]>;
  userStats(days: number): Promise<UserStats>;
}

export type UserStats = {
  total: number;
  byPlan: { free: number; pro: number };
  disabled: number;
  signups: { day: string; count: number }[];
};

/** Escape LIKE wildcards so a search for "a_b%" matches literally. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

type Row = Parameters<typeof toProfile>[0];

export function createSupabaseAdminRepository(db: SupabaseClient): AdminRepository {
  return {
    async listUsers({ search, offset, limit }) {
      let query = db
        .from('profiles')
        .select(PROFILE_COLUMNS, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (search) query = query.ilike('email', `%${escapeLike(search)}%`);
      const { data, error, count } = await query.returns<Row[]>();
      if (error) throw new RepositoryError(`profiles list failed: ${error.code}`);
      return { items: (data ?? []).map(toProfile), total: count ?? 0 };
    },

    async updateUser(id, patch) {
      const { data, error } = await db
        .from('profiles')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select(PROFILE_COLUMNS)
        .maybeSingle<Row>();
      if (error) throw new RepositoryError(`profiles update failed: ${error.code}`);
      return data ? toProfile(data) : null;
    },

    async userStats(days) {
      const count = async (filter?: { col: 'plan' | 'disabled'; value: string | boolean }) => {
        let q = db.from('profiles').select('id', { count: 'exact', head: true });
        if (filter) q = q.eq(filter.col, filter.value);
        const { count: n, error } = await q;
        if (error) throw new RepositoryError(`profiles count failed: ${error.code}`);
        return n ?? 0;
      };
      const [total, pro, disabled, signups] = await Promise.all([
        count(),
        count({ col: 'plan', value: 'pro' }),
        count({ col: 'disabled', value: true }),
        db.rpc('admin_signups_daily', { p_days: days }),
      ]);
      if (signups.error) throw new RepositoryError(`admin signups failed: ${signups.error.code}`);
      const rows = (signups.data ?? []) as { day: string; signups: number | string }[];
      return {
        total,
        byPlan: { free: total - pro, pro },
        disabled,
        signups: rows.map((r) => ({ day: r.day, count: Number(r.signups) })),
      };
    },

    async usageDaily(days) {
      const { data, error } = await db.rpc('admin_usage_daily', { p_days: days });
      if (error) throw new RepositoryError(`admin usage failed: ${error.code}`);
      return (
        (data ?? []) as {
          day: string;
          audio_ms: number | string;
          sessions: number | string;
          active_users: number | string;
          errors: number | string;
        }[]
      ).map((r) => ({
        day: r.day,
        audioMs: Number(r.audio_ms),
        sessions: Number(r.sessions),
        activeUsers: Number(r.active_users),
        errors: Number(r.errors),
      }));
    },
  };
}
