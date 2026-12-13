import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { minutes, type Me } from './lib/auth';
import { resetTime } from './lib/prefs';

/** Signed-in user, plan and today's usage, with sign out. */
export function Account({
  supabase,
  session,
  me,
  failed,
  onRetry,
}: {
  supabase: SupabaseClient;
  session: Session;
  me: Me | null;
  failed: boolean;
  onRetry: () => void;
}) {
  const limitMs = me?.usage.dailyLimitMs ?? 0;
  const pct = me && limitMs > 0 ? me.usage.todayMs / limitMs : 0;
  const left = me ? Math.max(0, minutes(limitMs, 'limit') - minutes(me.usage.todayMs, 'used')) : 0;

  return (
    <section className="grid gap-3 rounded-2xl bg-white/[0.03] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm">{session.user.email}</p>
          {me ? (
            <span
              className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                me.plan === 'pro' ? 'bg-indigo-500/20 text-indigo-200' : 'bg-white/10 text-white/60'
              }`}
            >
              {me.plan === 'pro' ? 'Pro plan' : 'Free plan'}
            </span>
          ) : (
            !failed && <p className="text-xs text-white/40">Loading account…</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className="rounded-lg bg-white/10 px-3 py-1.5 text-xs hover:bg-white/15"
        >
          Sign out
        </button>
      </div>

      {failed && !me && (
        <p className="flex items-center justify-between gap-2 text-xs text-amber-200/80">
          Couldn&apos;t load your account.
          <button type="button" onClick={onRetry} className="underline hover:text-white">
            Retry
          </button>
        </p>
      )}

      {me && (
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-white/60">Today</span>
            <span className="tabular-nums text-white/80">
              {minutes(me.usage.todayMs, 'used')} of {minutes(limitMs, 'limit')} min
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label="Dictation minutes used today"
            aria-valuenow={Math.min(100, Math.round(pct * 100))}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full ${pct >= 0.9 ? 'bg-red-500' : 'bg-indigo-500'}`}
              style={{ width: `${Math.min(100, Math.round(pct * 100))}%` }}
            />
          </div>
          <p className="text-[11px] text-white/40">
            {left > 0 ? `${left} min left` : 'Daily limit reached'} · resets at {resetTime()}
          </p>
        </div>
      )}
    </section>
  );
}
