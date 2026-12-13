import type { Profile, UsersRepository } from './users.repository.js';

export type UsersService = {
  /** Profile for a signed-in user, created if missing. Cached briefly. */
  getOrCreate(id: string, email: string | null): Promise<Profile>;
  /** Drop the cache entry after an admin change (plan, disabled). */
  invalidate(id: string): void;
};

export type UsersServiceOptions = {
  repo: UsersRepository;
  /** Short cache so connecting a dictation doesn't wait on the database every time. */
  cacheMs?: number;
  maxEntries?: number;
  now?: () => number;
};

export function createUsersService(opts: UsersServiceOptions): UsersService {
  const cacheMs = opts.cacheMs ?? 30_000;
  const maxEntries = opts.maxEntries ?? 5_000;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { at: number; profile: Profile }>();

  return {
    async getOrCreate(id, email) {
      const hit = cache.get(id);
      if (hit && now() - hit.at < cacheMs) return hit.profile;
      const profile = (await opts.repo.getById(id)) ?? (await opts.repo.ensure(id, email));
      if (cache.size >= maxEntries) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(id, { at: now(), profile });
      return profile;
    },
    invalidate(id) {
      cache.delete(id);
    },
  };
}
