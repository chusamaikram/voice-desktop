import type { FastifyBaseLogger } from 'fastify';
import type { AuthUser, Plan } from '../auth/auth.types.js';
import type { DailyUsage, UsageEvent, UsageRepository } from './usage.repository.js';

export type PlanLimits = Record<Plan, { dailyMinutes: number }>;

export type UsageService = {
  dailyLimitMs(plan: Plan): number;
  /** Audio used since 00:00 UTC today. */
  usedTodayMs(userId: string): Promise<number>;
  remainingTodayMs(user: AuthUser): Promise<number>;
  /** Fire-and-forget: a failed write is logged, never breaks a dictation. */
  record(event: UsageEvent, log: FastifyBaseLogger): void;
  daily(userId: string, days: number): Promise<DailyUsage[]>;
};

export const startOfUtcDay = (t: number): Date => {
  const d = new Date(t);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

export function createUsageService(opts: {
  repo: UsageRepository;
  limits: PlanLimits;
  now?: () => number;
}): UsageService {
  const now = opts.now ?? Date.now;
  const dailyLimitMs = (plan: Plan) => opts.limits[plan].dailyMinutes * 60_000;
  const usedTodayMs = (userId: string) => opts.repo.audioMsSince(userId, startOfUtcDay(now()));

  return {
    dailyLimitMs,
    usedTodayMs,
    async remainingTodayMs(user) {
      return Math.max(0, dailyLimitMs(user.plan) - (await usedTodayMs(user.id)));
    },
    record(event, log) {
      opts.repo.insert(event).catch((err: unknown) => {
        log.error({ err: err instanceof Error ? err.message : 'unknown' }, 'usage write failed');
      });
    },
    daily: (userId, days) => opts.repo.daily(userId, days),
  };
}
