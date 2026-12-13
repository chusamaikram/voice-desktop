import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client with the service role key: bypasses RLS, so it
 * must only ever be used by repositories that scope every query themselves.
 * Never expose it (or the key) to clients.
 */
export function createServerSupabase(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Readiness probe: can we reach the database with our key? */
export async function supabaseReachable(db: SupabaseClient): Promise<boolean> {
  const { error } = await db.from('profiles').select('id', { head: true }).limit(1);
  return !error;
}
