import { isEnhanceStyle, type EnhanceStyle } from '../enhance/prompts.js';
import { isSupportedLanguage, type AppConfig, type Mode } from './config.types.js';

/** What an admin may send. Every field optional; unknown fields never reach here. */
export type ConfigPatch = {
  freeDailyMinutes?: number;
  proDailyMinutes?: number;
  languages?: string[];
  enhanceEnabled?: boolean;
  enhanceStyles?: string[];
  defaultMode?: Mode;
  defaultStyle?: string;
  defaultLanguage?: string;
};

export class ConfigError extends Error {}

const minutes = (n: number, name: string) => {
  if (!Number.isInteger(n) || n < 1 || n > 1440) {
    throw new ConfigError(`${name} must be 1-1440 minutes`);
  }
  return n;
};

const unique = <T>(xs: T[]) => [...new Set(xs)];

/**
 * Applies a patch and returns the full, valid config, or throws ConfigError
 * with a message safe to show an admin. Never produces a config that would
 * lock users out (no languages, default outside the enabled lists, ...).
 */
export function applyConfigPatch(current: AppConfig, patch: ConfigPatch): AppConfig {
  if (Object.keys(patch).length === 0) throw new ConfigError('No changes');

  const languages = unique(patch.languages ?? current.languages);
  if (languages.length === 0) throw new ConfigError('Enable at least one language');
  const bad = languages.find((l) => !isSupportedLanguage(l));
  if (bad !== undefined) throw new ConfigError(`Unsupported language: ${bad.slice(0, 20)}`);

  const styleList = unique(patch.enhanceStyles ?? current.enhance.styles);
  if (!styleList.every(isEnhanceStyle)) throw new ConfigError('Unknown enhancement style');
  const styles = styleList as EnhanceStyle[];
  const enabled = patch.enhanceEnabled ?? current.enhance.enabled;
  if (enabled && styles.length === 0) {
    throw new ConfigError('Enable at least one style, or turn Enhanced mode off');
  }

  const mode = patch.defaultMode ?? current.defaults.mode;
  if (mode !== 'instant' && mode !== 'enhanced') throw new ConfigError('Unknown default mode');
  if (mode === 'enhanced' && !enabled) {
    throw new ConfigError('Default mode can’t be Enhanced while Enhanced mode is off');
  }

  // Defaults follow the enabled lists when an admin narrows them.
  const wantedStyle = patch.defaultStyle ?? current.defaults.style;
  if (!isEnhanceStyle(wantedStyle)) throw new ConfigError('Unknown default style');
  let style: EnhanceStyle = wantedStyle;
  if (styles.length > 0 && !styles.includes(style)) {
    if (patch.defaultStyle !== undefined) throw new ConfigError('Default style must be enabled');
    style = styles[0] ?? style;
  }
  let language = patch.defaultLanguage ?? current.defaults.language;
  if (!languages.includes(language)) {
    if (patch.defaultLanguage !== undefined) {
      throw new ConfigError('Default language must be enabled');
    }
    language = languages[0] ?? language;
  }

  return {
    limits: {
      free: {
        dailyMinutes: minutes(
          patch.freeDailyMinutes ?? current.limits.free.dailyMinutes,
          'Free limit',
        ),
      },
      pro: {
        dailyMinutes: minutes(
          patch.proDailyMinutes ?? current.limits.pro.dailyMinutes,
          'Pro limit',
        ),
      },
    },
    languages,
    enhance: { enabled, styles },
    defaults: { mode, style, language },
    updatedAt: current.updatedAt,
  };
}
