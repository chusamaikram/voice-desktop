import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const configError =
  !url || !key ? 'Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.' : null;

// Publishable key only. Admin rights are enforced by the server on every call.
export const supabase = createClient(url ?? 'http://invalid.localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
