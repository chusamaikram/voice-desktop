import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Session } from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';

export type AuthState =
  | { status: 'disabled' } // sign-in not configured (dev: VOICE_API_TOKEN)
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; session: Session };

/** Keeps the Supabase session and hands the current access token to Rust. */
export function useAuth(): AuthState {
  const supabase = getSupabase();
  const [state, setState] = useState<AuthState>(
    supabase ? { status: 'loading' } : { status: 'disabled' },
  );

  useEffect(() => {
    if (!supabase) return;
    const apply = (session: Session | null) => {
      void invoke('set_access_token', { token: session?.access_token ?? null });
      setState(session ? { status: 'signed_in', session } : { status: 'signed_out' });
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));

    // The main window is often hidden, where timers are throttled. getSession()
    // refreshes an expiring token, so poll it and also on focus.
    const keepFresh = () => void supabase.auth.getSession();
    const id = setInterval(keepFresh, 60_000);
    window.addEventListener('focus', keepFresh);
    return () => {
      sub.subscription.unsubscribe();
      clearInterval(id);
      window.removeEventListener('focus', keepFresh);
    };
  }, [supabase]);

  return state;
}
