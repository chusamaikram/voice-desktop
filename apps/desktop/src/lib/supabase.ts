import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { secureStorage } from './secure-storage';

// Public by design: the publishable (anon) key only allows what RLS permits.
// Never put the service role key in the desktop app.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

let client: SupabaseClient | null | undefined;

/**
 * One client for the main window only (the pill window must not create a
 * second one: two auto-refreshing clients would race the refresh token).
 * Null when sign-in isn't configured (local dev with VOICE_API_TOKEN).
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client =
    url && key
      ? createClient(url, key, {
          auth: {
            storage: secureStorage,
            storageKey: 'voice-auth',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
          },
        })
      : null;
  return client;
}
