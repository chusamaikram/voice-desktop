export type Mode = 'instant' | 'enhanced';
export const STYLES = ['natural', 'professional', 'casual', 'email'] as const;
export type Style = (typeof STYLES)[number];
export type Language = { code: string; label: string };

export type AppConfig = {
  limits: { free: { dailyMinutes: number }; pro: { dailyMinutes: number } };
  languages: string[];
  enhance: { enabled: boolean; styles: Style[] };
  defaults: { mode: Mode; style: Style; language: string };
  updatedAt: string | null;
};
export type AdminConfig = { config: AppConfig; supportedLanguages: Language[] };

/** The editable form, flat, matching the PATCH body. */
export type ConfigDraft = {
  freeDailyMinutes: number;
  proDailyMinutes: number;
  languages: string[];
  enhanceEnabled: boolean;
  enhanceStyles: Style[];
  defaultMode: Mode;
  defaultStyle: Style;
  defaultLanguage: string;
};
export type ConfigPatch = Partial<ConfigDraft>;

export const toDraft = (c: AppConfig): ConfigDraft => ({
  freeDailyMinutes: c.limits.free.dailyMinutes,
  proDailyMinutes: c.limits.pro.dailyMinutes,
  languages: [...c.languages],
  enhanceEnabled: c.enhance.enabled,
  enhanceStyles: [...c.enhance.styles],
  defaultMode: c.defaults.mode,
  defaultStyle: c.defaults.style,
  defaultLanguage: c.defaults.language,
});

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** Only the fields that changed, so a save never resends untouched settings. */
export function diffConfig(saved: ConfigDraft, draft: ConfigDraft): ConfigPatch {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(draft) as (keyof ConfigDraft)[]) {
    const a = saved[key];
    const b = draft[key];
    const changed = Array.isArray(a) && Array.isArray(b) ? !sameSet(a, b) : a !== b;
    if (changed) patch[key] = b;
  }
  return patch as ConfigPatch;
}

/** Quick checks before saving; the server re-checks everything. */
export function draftProblem(d: ConfigDraft): string | null {
  for (const [n, label] of [
    [d.freeDailyMinutes, 'Free'],
    [d.proDailyMinutes, 'Pro'],
  ] as const) {
    if (!Number.isInteger(n) || n < 1 || n > 1440) return `${label} limit must be 1–1440 minutes.`;
  }
  if (d.languages.length === 0) return 'Enable at least one language.';
  if (!d.languages.includes(d.defaultLanguage)) return 'The default language must be enabled.';
  if (d.enhanceEnabled && d.enhanceStyles.length === 0) {
    return 'Enable at least one style, or turn Enhanced mode off.';
  }
  if (d.defaultMode === 'enhanced' && !d.enhanceEnabled) {
    return 'Default mode can’t be Enhanced while Enhanced mode is off.';
  }
  if (d.enhanceStyles.length > 0 && !d.enhanceStyles.includes(d.defaultStyle)) {
    return 'The default style must be enabled.';
  }
  return null;
}

/** One readable line per changed field, for the confirm step. */
export function describeChanges(patch: ConfigPatch, languages: Language[]): string[] {
  const name = (code: string) => languages.find((l) => l.code === code)?.label ?? code;
  const out: string[] = [];
  if (patch.freeDailyMinutes !== undefined)
    out.push(`Free limit: ${patch.freeDailyMinutes} min/day`);
  if (patch.proDailyMinutes !== undefined) out.push(`Pro limit: ${patch.proDailyMinutes} min/day`);
  if (patch.languages) out.push(`Languages: ${patch.languages.map(name).join(', ')}`);
  if (patch.enhanceEnabled !== undefined)
    out.push(`Enhanced mode: ${patch.enhanceEnabled ? 'on' : 'off'}`);
  if (patch.enhanceStyles) out.push(`Styles: ${patch.enhanceStyles.join(', ') || 'none'}`);
  if (patch.defaultMode) out.push(`Default mode: ${patch.defaultMode}`);
  if (patch.defaultStyle) out.push(`Default style: ${patch.defaultStyle}`);
  if (patch.defaultLanguage) out.push(`Default language: ${name(patch.defaultLanguage)}`);
  return out;
}

/** Toggle `item` in a list, keeping the original order of `all`. */
export function toggle<T extends string>(list: T[], item: T, all: readonly T[]): T[] {
  const set = new Set(list);
  if (set.has(item)) set.delete(item);
  else set.add(item);
  return all.filter((x) => set.has(x));
}
