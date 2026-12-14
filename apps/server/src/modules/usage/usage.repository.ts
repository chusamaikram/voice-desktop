import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositoryError } from '../users/users.repository.js';

export type UsageOutcome = 'ok' | 'cancelled' | 'error' | 'timeout';

/** One dictation. Sizes and timings only: never transcript text. */
export type UsageEvent = {
  userId: string;
  startedAt: Date;
  audioMs: number;
  outputChars: number;
  mode: 'instant' | 'enhanced';
  enhanced: boolean;
  sttLatencyMs: number | null;
  enhanceLatencyMs: number | null;
  outcome: UsageOutcome;
};

export type DailyUsage = { day: string; audioMs: number; sessions: number; outputChars: number };

export interface UsageRepository {
  insert(event: UsageEvent): Promise<void>;
  audioMsSince(userId: string, since: Date): Promise<number>;
  daily(userId: string, days: number): Promise<DailyUsage[]>;
}

export function createSupabaseUsageRepository(db: SupabaseClient): UsageRepository {
  return {
    async insert(e) {
      const { error } = await db.from('usage_events').insert({
        user_id: e.userId,
        started_at: e.startedAt.toISOString(),
        audio_ms: Math.round(e.audioMs),
        output_chars: e.outputChars,
        mode: e.mode,
        enhanced: e.enhanced,
        stt_latency_ms: e.sttLatencyMs,
        enhance_latency_ms: e.enhanceLatencyMs,
        outcome: e.outcome,
      });
      if (error) throw new RepositoryError(`usage insert failed: ${error.code}`);
    },

    async audioMsSince(userId, since) {
      const { data, error } = await db.rpc('usage_audio_ms_since', {
        p_user: userId,
        p_since: since.toISOString(),
      });
      if (error) throw new RepositoryError(`usage sum failed: ${error.code}`);
      return Number(data ?? 0);
    },

    async daily(userId, days) {
      const { data, error } = await db.rpc('usage_daily', { p_user: userId, p_days: days });
      if (error) throw new RepositoryError(`usage daily failed: ${error.code}`);
      const rows = (data ?? []) as {
        day: string;
        audio_ms: number | string;
        sessions: number | string;
        output_chars: number | string;
      }[];
      return rows.map((r) => ({
        day: r.day,
        audioMs: Number(r.audio_ms),
        sessions: Number(r.sessions),
        outputChars: Number(r.output_chars),
      }));
    },
  };
}
