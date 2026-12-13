import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositoryError } from '../users/users.repository.js';
import type { AppConfig } from './config.types.js';

export interface ConfigRepository {
  get(): Promise<AppConfig | null>;
  save(config: AppConfig, actorId: string): Promise<AppConfig>;
}

type Row = {
  free_daily_minutes: number;
  pro_daily_minutes: number;
  languages: string[];
  enhance_enabled: boolean;
  enhance_styles: string[];
  default_mode: string;
  default_style: string;
  default_language: string;
  updated_at: string;
};

const COLUMNS =
  'free_daily_minutes, pro_daily_minutes, languages, enhance_enabled, enhance_styles, default_mode, default_style, default_language, updated_at';

/** DB rows are trusted only after the service re-validates them. */
const toConfig = (r: Row): AppConfig => ({
  limits: {
    free: { dailyMinutes: r.free_daily_minutes },
    pro: { dailyMinutes: r.pro_daily_minutes },
  },
  languages: r.languages,
  enhance: {
    enabled: r.enhance_enabled,
    styles: r.enhance_styles as AppConfig['enhance']['styles'],
  },
  defaults: {
    mode: r.default_mode === 'enhanced' ? 'enhanced' : 'instant',
    style: r.default_style as AppConfig['defaults']['style'],
    language: r.default_language,
  },
  updatedAt: r.updated_at,
});

export function createSupabaseConfigRepository(db: SupabaseClient): ConfigRepository {
  return {
    async get() {
      const { data, error } = await db
        .from('app_config')
        .select(COLUMNS)
        .eq('id', true)
        .maybeSingle<Row>();
      if (error) throw new RepositoryError(`app_config select failed: ${error.code}`);
      return data ? toConfig(data) : null;
    },

    async save(c, actorId) {
      const { data, error } = await db
        .from('app_config')
        .upsert({
          id: true,
          free_daily_minutes: c.limits.free.dailyMinutes,
          pro_daily_minutes: c.limits.pro.dailyMinutes,
          languages: c.languages,
          enhance_enabled: c.enhance.enabled,
          enhance_styles: c.enhance.styles,
          default_mode: c.defaults.mode,
          default_style: c.defaults.style,
          default_language: c.defaults.language,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        })
        .select(COLUMNS)
        .single<Row>();
      if (error) throw new RepositoryError(`app_config upsert failed: ${error.code}`);
      return toConfig(data);
    },
  };
}
