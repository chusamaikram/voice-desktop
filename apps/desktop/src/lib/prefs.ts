import { STYLES, type Mode, type Settings, type Style } from '../types';

/** What the admin allows, from GET /v1/config. */
export type RemoteConfig = {
  languages: { code: string; label: string }[];
  enhance: { enabled: boolean; styles: Style[] };
  defaults: { mode: Mode; style: Style; language: string };
  dailyLimitMs: number;
};

export type Prefs = Pick<Settings, 'mode' | 'style' | 'language'>;

/**
 * Fits the user's preferences to what the admin enabled. A new user gets the
 * admin defaults; a saved choice that was turned off falls back to the
 * default, with a note saying what changed.
 */
export function resolvePrefs(
  settings: Settings,
  config: RemoteConfig,
): { prefs: Prefs; notes: string[] } {
  const codes = config.languages.map((l) => l.code);
  const label = (code: string) => config.languages.find((l) => l.code === code)?.label ?? code;
  const styles = config.enhance.enabled ? config.enhance.styles : [];
  const firstOk = <T>(list: readonly T[], ...wanted: T[]) =>
    wanted.find((w) => list.includes(w)) ?? list[0];

  if (!settings.customized) {
    return {
      prefs: {
        mode: config.enhance.enabled ? config.defaults.mode : 'instant',
        style: firstOk(styles, config.defaults.style) ?? settings.style,
        language: firstOk(codes, config.defaults.language) ?? settings.language,
      },
      notes: [],
    };
  }

  const notes: string[] = [];
  let { mode, style, language } = settings;
  if (!codes.includes(language)) {
    const next = firstOk(codes, config.defaults.language);
    if (next) {
      notes.push(`${label(language)} was turned off, so Voice switched to ${label(next)}.`);
      language = next;
    }
  }
  if (mode === 'enhanced' && !config.enhance.enabled) {
    notes.push('Enhanced mode was turned off, so Voice switched to Instant.');
    mode = 'instant';
  }
  if (styles.length > 0 && !styles.includes(style)) {
    const next = firstOk(styles, config.defaults.style) ?? style;
    if (mode === 'enhanced') {
      notes.push(`The ${style} style was turned off, so Voice switched to ${next}.`);
    }
    style = next;
  }
  return { prefs: { mode, style, language }, notes };
}

export const samePrefs = (a: Prefs, b: Prefs) =>
  a.mode === b.mode && a.style === b.style && a.language === b.language;

/** Styles to offer: the admin's list, or all of them if config isn't loaded. */
export const offeredStyles = (config: RemoteConfig | null): readonly Style[] =>
  config ? config.enhance.styles : STYLES;

/** Next 00:00 UTC (when the daily limit resets), as local clock time. */
export function resetTime(now = Date.now(), locale?: string): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return new Date(next).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}
