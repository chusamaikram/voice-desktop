import { describe, expect, it, vi } from 'vitest';
import { ActiveSessions } from '../../../src/modules/stt/active-sessions.js';
import { createUsageService, startOfUtcDay } from '../../../src/modules/usage/usage.service.js';
import { createUsersService } from '../../../src/modules/users/users.service.js';
import { ALICE, InMemoryUsageRepo, InMemoryUsersRepo, usage } from '../../helpers/fakes.js';

describe('usage service', () => {
  const limits = { free: { dailyMinutes: 30 }, pro: { dailyMinutes: 600 } };

  it('counts only today (UTC) toward the quota', async () => {
    const repo = new InMemoryUsageRepo();
    const now = Date.parse('2026-12-14T09:00:00Z');
    await repo.insert(usage(ALICE, 60_000, new Date('2026-12-13T23:59:00Z')));
    await repo.insert(usage(ALICE, 120_000, new Date('2026-12-14T00:01:00Z')));
    const svc = createUsageService({ repo, limits, now: () => now });
    expect(await svc.usedTodayMs(ALICE)).toBe(120_000);
    const user = {
      id: ALICE,
      email: null,
      role: 'user' as const,
      plan: 'free' as const,
      isDev: false,
    };
    expect(await svc.remainingTodayMs(user)).toBe(30 * 60_000 - 120_000);
    expect(startOfUtcDay(now).toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });

  it('never lets a failed usage write throw', async () => {
    const repo = new InMemoryUsageRepo();
    repo.insert = () => Promise.reject(new Error('db down'));
    const log = { error: vi.fn() };
    const svc = createUsageService({ repo, limits });
    svc.record(usage(ALICE, 1), log as never);
    await new Promise((r) => setTimeout(r, 0));
    expect(log.error).toHaveBeenCalledOnce();
  });
});

describe('users service', () => {
  it('caches profiles briefly and can invalidate', async () => {
    const repo = new InMemoryUsersRepo([{ id: ALICE }]);
    const spy = vi.spyOn(repo, 'getById');
    let t = 0;
    const svc = createUsersService({ repo, cacheMs: 1000, now: () => t });
    await svc.getOrCreate(ALICE, null);
    await svc.getOrCreate(ALICE, null);
    expect(spy).toHaveBeenCalledTimes(1);
    svc.invalidate(ALICE);
    await svc.getOrCreate(ALICE, null);
    t = 5000;
    await svc.getOrCreate(ALICE, null);
    expect(spy).toHaveBeenCalledTimes(3);
  });
});

describe('active sessions', () => {
  it('limits per user and releases once', () => {
    const a = new ActiveSessions(1);
    const release = a.tryAcquire(ALICE);
    expect(release).not.toBeNull();
    expect(a.tryAcquire(ALICE)).toBeNull();
    expect(a.tryAcquire('other')).not.toBeNull();
    release?.();
    release?.();
    expect(a.count(ALICE)).toBe(0);
    expect(a.tryAcquire(ALICE)).not.toBeNull();
  });
});
