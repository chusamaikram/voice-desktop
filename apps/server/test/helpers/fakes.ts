import { buildApp, type AppOptions } from '../../src/app.js';
import type {
  AdminRepository,
  DailySummary,
  UserPatch,
  UserStats,
} from '../../src/modules/admin/admin.repository.js';
import type {
  ProviderSettings,
  ProvidersRepository,
} from '../../src/modules/providers/providers.repository.js';
import type { TokenVerifier, VerifiedToken } from '../../src/modules/auth/auth.types.js';
import type {
  DailyUsage,
  UsageEvent,
  UsageRepository,
} from '../../src/modules/usage/usage.repository.js';
import type { Profile, UsersRepository } from '../../src/modules/users/users.repository.js';
import type { ConfigRepository } from '../../src/modules/config/config.repository.js';
import type { AppConfig } from '../../src/modules/config/config.types.js';
import { FakeUpstream, TOKEN } from './index.js';

// Synthetic users only (ZAPTA: no real personal data in tests).
export const ALICE = '11111111-1111-4111-8111-111111111111';
export const BOB = '22222222-2222-4222-8222-222222222222';
export const ADMIN = '33333333-3333-4333-8333-333333333333';
export const DISABLED = '44444444-4444-4444-8444-444444444444';

export class InMemoryUsersRepo implements UsersRepository {
  readonly profiles = new Map<string, Profile>();
  constructor(seed: Partial<Profile>[] = []) {
    for (const p of seed) this.put(p);
  }
  put(p: Partial<Profile>): Profile {
    const full: Profile = {
      id: p.id ?? ALICE,
      email: p.email ?? null,
      plan: p.plan ?? 'free',
      disabled: p.disabled ?? false,
      createdAt: p.createdAt ?? '2026-12-01T00:00:00.000Z',
    };
    this.profiles.set(full.id, full);
    return full;
  }
  async getById(id: string) {
    return this.profiles.get(id) ?? null;
  }
  async ensure(id: string, email: string | null) {
    return this.profiles.get(id) ?? this.put({ id, email });
  }
}

export class InMemoryUsageRepo implements UsageRepository {
  readonly events: UsageEvent[] = [];
  async insert(e: UsageEvent) {
    this.events.push(e);
  }
  async audioMsSince(userId: string, since: Date) {
    return this.events
      .filter((e) => e.userId === userId && e.startedAt >= since)
      .reduce((n, e) => n + e.audioMs, 0);
  }
  async daily(userId: string): Promise<DailyUsage[]> {
    const byDay = new Map<string, DailyUsage>();
    for (const e of this.events.filter((e) => e.userId === userId)) {
      const day = e.startedAt.toISOString().slice(0, 10);
      const d = byDay.get(day) ?? { day, audioMs: 0, sessions: 0, outputChars: 0 };
      d.audioMs += e.audioMs;
      d.sessions += 1;
      d.outputChars += e.outputChars;
      byDay.set(day, d);
    }
    return [...byDay.values()];
  }
}

export class InMemoryAdminRepo implements AdminRepository {
  readonly updates: { id: string; patch: UserPatch }[] = [];
  constructor(
    private readonly users: InMemoryUsersRepo,
    private readonly usageRepo: InMemoryUsageRepo,
  ) {}
  async listUsers(q: { search: string | null; offset: number; limit: number }) {
    const all = [...this.users.profiles.values()].filter(
      (p) => !q.search || (p.email ?? '').includes(q.search),
    );
    return { items: all.slice(q.offset, q.offset + q.limit), total: all.length };
  }
  async updateUser(id: string, patch: UserPatch) {
    const p = this.users.profiles.get(id);
    if (!p) return null;
    this.updates.push({ id, patch });
    return this.users.put({ ...p, ...patch });
  }
  async userStats(): Promise<UserStats> {
    const all = [...this.users.profiles.values()];
    const pro = all.filter((u) => u.plan === 'pro').length;
    return {
      total: all.length,
      byPlan: { free: all.length - pro, pro },
      disabled: all.filter((u) => u.disabled).length,
      signups: [{ day: new Date().toISOString().slice(0, 10), count: all.length }],
    };
  }
  async usageDaily(): Promise<DailySummary[]> {
    const byDay = new Map<string, DailySummary & { ids: Set<string> }>();
    for (const e of this.usageRepo.events) {
      const day = e.startedAt.toISOString().slice(0, 10);
      const d = byDay.get(day) ?? {
        day,
        audioMs: 0,
        sessions: 0,
        activeUsers: 0,
        errors: 0,
        ids: new Set<string>(),
      };
      d.audioMs += e.audioMs;
      d.sessions += 1;
      d.ids.add(e.userId);
      d.activeUsers = d.ids.size;
      if (e.outcome === 'error') d.errors += 1;
      byDay.set(day, d);
    }
    return [...byDay.values()].map((d) => ({
      day: d.day,
      audioMs: d.audioMs,
      sessions: d.sessions,
      activeUsers: d.activeUsers,
      errors: d.errors,
    }));
  }
}

export const usage = (userId: string, audioMs: number, at = new Date()): UsageEvent => ({
  userId,
  startedAt: at,
  audioMs,
  outputChars: 10,
  mode: 'instant',
  enhanced: false,
  sttLatencyMs: 100,
  enhanceLatencyMs: null,
  outcome: 'ok',
});

/** Token "tok-<id>" verifies as that user; "tok-<id>-admin" as an admin. */
export const fakeVerifier: TokenVerifier = async (token) => {
  const m = /^tok-([0-9a-f-]{36})(-admin)?$/.exec(token);
  if (!m?.[1]) return null;
  const v: VerifiedToken = { sub: m[1], email: null, role: m[2] ? 'admin' : 'user' };
  return v;
};

export const bearer = (id: string, admin = false) => ({
  authorization: `Bearer tok-${id}${admin ? '-admin' : ''}`,
});

export type TestApp = Awaited<ReturnType<typeof buildApp>>;

/** A full app with fakes for every external dependency. */
export async function makeTestApp(extra: Partial<AppOptions> = {}) {
  const users = new InMemoryUsersRepo([
    { id: ALICE },
    { id: BOB, plan: 'pro' },
    { id: ADMIN },
    { id: DISABLED, disabled: true },
  ]);
  const usageRepo = new InMemoryUsageRepo();
  const adminRepo = new InMemoryAdminRepo(users, usageRepo);
  const configRepo = new InMemoryConfigRepo();
  const providersRepo = new InMemoryProvidersRepo();
  const upstream = new FakeUpstream();
  const app = await buildApp({
    upstreamFactory: upstream.factory,
    enhancer: null,
    maxSessionSeconds: 60,
    rateLimitMax: 1000,
    logLevel: 'silent',
    auth: { verifyToken: fakeVerifier, staticToken: TOKEN },
    repos: {
      users,
      usage: usageRepo,
      admin: adminRepo,
      config: configRepo,
      providers: providersRepo,
    },
    limits: { free: { dailyMinutes: 1 }, pro: { dailyMinutes: 10 } },
    corsOrigins: ['https://dashboard.test'],
    ...extra,
  });
  await app.ready();
  return { app, users, usageRepo, adminRepo, configRepo, providersRepo, upstream };
}

export class InMemoryConfigRepo implements ConfigRepository {
  row: AppConfig | null = null;
  saves: { actorId: string; config: AppConfig }[] = [];
  failReads = false;
  async get() {
    if (this.failReads) throw new Error('db down');
    return this.row;
  }
  async save(config: AppConfig, actorId: string) {
    this.saves.push({ actorId, config });
    this.row = { ...config, updatedAt: new Date().toISOString() };
    return this.row;
  }
}

export class InMemoryProvidersRepo implements ProvidersRepository {
  row: ProviderSettings | null = null;
  saves: { actorId: string; settings: ProviderSettings }[] = [];
  failReads = false;
  async get() {
    if (this.failReads) throw new Error('db down');
    return this.row;
  }
  async save(settings: ProviderSettings, actorId: string) {
    this.saves.push({ actorId, settings });
    this.row = { ...settings, updatedAt: new Date().toISOString() };
    return this.row;
  }
}
