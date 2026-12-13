/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Voice server base URL, e.g. https://voice-server.onrender.com (public). */
  readonly VITE_API_URL?: string;
  /** Supabase project URL (public). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable/anon key (public by design; the server enforces admin). */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
