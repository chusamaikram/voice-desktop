import type { FastifyBaseLogger } from 'fastify';
import { AppError } from '../../lib/errors.js';
import type { Plan } from '../auth/auth.types.js';
import type { ConfigRepository } from './config.repository.js';
import { fallbackConfig, isSupportedLanguage, type AppConfig } from './config.types.js';
import { applyConfigPatch, ConfigError, type ConfigPatch } from './config.validation.js';

export type ConfigService = {
  /** Current config: cached briefly, never throws (falls back to defaults). */
  get(log?: FastifyBaseLogger): Promise<AppConfig>;
  dailyLimitMs(plan: Plan): Promise<number>;
  update(actorId: string, patch: ConfigPatch, log: FastifyBaseLogger): Promise<AppConfig>;
};

export function createConfigService(opts: {
  repo: ConfigRepository;
  /** Env limits, used only when the row is missing or unreadable. */
  fallbackLimits: AppConfig['limits'];
  cacheMs?: number;
  now?: () => number;
}): ConfigService {
  const cacheMs = opts.cacheMs ?? 30_000;
  const now = opts.now ?? Date.now;
  const fallback = fallbackConfig(opts.fallbackLimits);
  let cached: { at: number; config: AppConfig } | null = null;

  /** Re-check a stored row (the language allow-list may have shrunk since). */
  const sanitize = (row: AppConfig): AppConfig =>
    applyConfigPatch(row, { languages: row.languages.filter(isSupportedLanguage) });

  async function load(log?: FastifyBaseLogger): Promise<AppConfig> {
    if (cached && now() - cached.at < cacheMs) return cached.config;
    let config = fallback;
    try {
      const row = await opts.repo.get();
      if (row) config = sanitize(row);
    } catch (err) {
      log?.error(
        { err: err instanceof Error ? err.message : 'unknown' },
        'config load failed; using defaults',
      );
    }
    cached = { at: now(), config };
    return config;
  }

  return {
    get: load,
    async dailyLimitMs(plan) {
      return (await load()).limits[plan].dailyMinutes * 60_000;
    },
    async update(actorId, patch, log) {
      cached = null;
      // Read the row directly: if the DB is unreachable, fail instead of
      // overwriting real settings with fallback defaults.
      const row = await opts.repo.get();
      const current = row ? sanitize(row) : fallback;
      let next: AppConfig;
      try {
        next = applyConfigPatch(current, patch);
      } catch (err) {
        if (err instanceof ConfigError)
          throw new AppError(400, 'invalid_config', err.message, err.message);
        throw err;
      }
      const saved = await opts.repo.save(next, actorId);
      cached = { at: now(), config: saved };
      log.info(
        { audit: 'admin.config.update', actorId, fields: Object.keys(patch) },
        'admin action',
      );
      return saved;
    },
  };
}
