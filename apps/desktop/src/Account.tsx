import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { httpBase, minutes, type Me } from './lib/auth';

/** Signed-in user, today's usage and sign out. Refreshes after each dictation. */
export function Account({
  supabase,
  session,
  serverUrl,
  refreshKey,
}: {
  supabase: SupabaseClient;
  session: Session;
  serverUrl: string;
  refreshKey: number;
}) {
  const [me, setMe] = useState<Me | null>(null);
  const token = session.access_token;

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`${httpBase(serverUrl)}/v1/me`, {
      headers: { authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<Me>) : null))
      .then(setMe)
      .catch(() => undefined); // offline: the rest of the app still works
    return () => ctrl.abort();
  }, [serverUrl, token, refreshKey]);

  const used = me ? minutes(me.usage.todayMs, 'used') : null;
  const limit = me ? minutes(me.usage.dailyLimitMs, 'limit') : null;
  const pct = me && me.usage.dailyLimitMs > 0 ? me.usage.todayMs / me.usage.dailyLimitMs : 0;

  return (
    <section className="grid gap-2 rounded-2xl bg-white/[0.03] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm">{session.user.email}</p>
          <p className="text-xs capitalize text-white/40">{me?.plan ?? '…'} plan</p>
        </div>
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          Sign out
        </button>
      </div>
      {me && (
        <div className="grid gap-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full ${pct >= 0.9 ? 'bg-red-500' : 'bg-indigo-500'}`}
              style={{ width: `${Math.min(100, Math.round(pct * 100))}%` }}
            />
          </div>
          <p className="text-xs text-white/50">
            {used} of {limit} min used today (resets 00:00 UTC)
          </p>
        </div>
      )}
    </section>
  );
}
