/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL (public). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable/anon key (public by design; RLS protects data). */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
