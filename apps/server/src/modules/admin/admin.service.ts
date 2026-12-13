import type { FastifyBaseLogger } from 'fastify';
import { AppError, notFound } from '../../lib/errors.js';
import type { UsageService } from '../usage/usage.service.js';
import type { Profile, UsersRepository } from '../users/users.repository.js';
import type { UsersService } from '../users/users.service.js';
import type { AdminRepository, DailySummary, UserPatch } from './admin.repository.js';

export type AdminService = ReturnType<typeof createAdminService>;

export function createAdminService(deps: {
  repo: AdminRepository;
  usersRepo: UsersRepository;
  users: UsersService;
  usage: UsageService;
}) {
  return {
    async listUsers(q: { search?: string; page: number; limit: number }) {
      const search = q.search?.trim() || null;
      const page = await deps.repo.listUsers({
        search,
        offset: (q.page - 1) * q.limit,
        limit: q.limit,
      });
      return { ...page, page: q.page, limit: q.limit };
    },

    async getUser(id: string) {
      const profile = await deps.usersRepo.getById(id);
      if (!profile) throw notFound();
      const [todayMs, days, dailyLimitMs] = await Promise.all([
        deps.usage.usedTodayMs(id),
        deps.usage.daily(id, 30),
        deps.usage.dailyLimitMs(profile.plan),
      ]);
      return {
        profile,
        usage: { todayMs, dailyLimitMs, days },
      };
    },

    /**
     * Only plan and disabled can change (allow-list). Admins can't disable
     * themselves, so there is always a way back in. Every change is logged
     * with ids only.
     */
    async updateUser(
      actorId: string,
      id: string,
      patch: UserPatch,
      log: FastifyBaseLogger,
    ): Promise<Profile> {
      const clean: UserPatch = {};
      if (patch.plan !== undefined) clean.plan = patch.plan;
      if (patch.disabled !== undefined) clean.disabled = patch.disabled;
      if (Object.keys(clean).length === 0) throw new AppError(400, 'bad_request');
      if (actorId === id && clean.disabled === true) throw new AppError(400, 'cannot_disable_self');

      const updated = await deps.repo.updateUser(id, clean);
      if (!updated) throw notFound();
      deps.users.invalidate(id);
      log.info(
        { audit: 'admin.user.update', actorId, targetId: id, changes: clean },
        'admin action',
      );
      return updated;
    },

    userStats: (days: number) => deps.repo.userStats(days),

    async summary(days: number) {
      const daily: DailySummary[] = await deps.repo.usageDaily(days);
      const today = daily.at(-1);
      const todayKey = new Date().toISOString().slice(0, 10);
      const isToday = today?.day === todayKey;
      return {
        today: {
          audioMs: isToday ? today.audioMs : 0,
          sessions: isToday ? today.sessions : 0,
          activeUsers: isToday ? today.activeUsers : 0,
          errors: isToday ? today.errors : 0,
        },
        daily,
      };
    },
  };
}
