import type { SupabaseClient } from '@supabase/supabase-js';
import type { Plan } from '../auth/auth.types.js';

export type Profile = {
  id: string;
  email: string | null;
  plan: Plan;
  disabled: boolean;
  createdAt: string;
};

/** Data access for profiles. The Supabase implementation runs with the service role. */
export interface UsersRepository {
  getById(id: string): Promise<Profile | null>;
  /** Insert if missing (users created before the sign-up trigger existed). */
  ensure(id: string, email: string | null): Promise<Profile>;
}

type ProfileRow = {
  id: string;
  email: string | null;
  plan: Plan;
  disabled: boolean;
  created_at: string;
};

export const PROFILE_COLUMNS = 'id, email, plan, disabled, created_at';

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  email: r.email,
  plan: r.plan === 'pro' ? 'pro' : 'free',
  disabled: r.disabled,
  createdAt: r.created_at,
});

/** Thrown for database failures; mapped to a generic 500. Never includes row data. */
export class RepositoryError extends Error {}

export function createSupabaseUsersRepository(db: SupabaseClient): UsersRepository {
  return {
    async getById(id) {
      const { data, error } = await db
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', id)
        .maybeSingle<ProfileRow>();
      if (error) throw new RepositoryError(`profiles select failed: ${error.code}`);
      return data ? toProfile(data) : null;
    },

    async ensure(id, email) {
      const { data, error } = await db
        .from('profiles')
        .upsert({ id, email }, { onConflict: 'id', ignoreDuplicates: true })
        .select(PROFILE_COLUMNS)
        .maybeSingle<ProfileRow>();
      if (error) throw new RepositoryError(`profiles upsert failed: ${error.code}`);
      if (data) return toProfile(data);
      const existing = await this.getById(id);
      if (!existing) throw new RepositoryError('profile missing after upsert');
      return existing;
    },
  };
}
