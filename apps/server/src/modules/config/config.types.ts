import { ENHANCE_STYLES, type EnhanceStyle } from '../enhance/prompts.js';
import type { Plan } from '../auth/auth.types.js';

export type Mode = 'instant' | 'enhanced';

/** Admin-managed settings, one row in public.app_config. */
export type AppConfig = {
  limits: Record<Plan, { dailyMinutes: number }>;
  languages: string[];
  enhance: { enabled: boolean; styles: EnhanceStyle[] };
  defaults: { mode: Mode; style: EnhanceStyle; language: string };
  updatedAt: string | null;
};

export const ALL_STYLES: readonly EnhanceStyle[] = ENHANCE_STYLES;

/**
 * Languages admins may enable. Deepgram nova-3 streaming codes, verified
 * 2026-12-15 against https://developers.deepgram.com/docs/models-languages-overview
 * and .../multilingual-code-switching. "multi" = auto-detect / code-switching.
 */
export const SUPPORTED_LANGUAGES: Readonly<Record<string, string>> = {
  multi: 'Auto-detect (multilingual)',
  en: 'English',
  'en-US': 'English (US)',
  'en-GB': 'English (UK)',
  'en-IN': 'English (India)',
  'en-AU': 'English (Australia)',
  ar: 'Arabic',
  bn: 'Bengali',
  bg: 'Bulgarian',
  ca: 'Catalan',
  zh: 'Chinese (Mandarin, Simplified)',
  'zh-TW': 'Chinese (Mandarin, Traditional)',
  'zh-HK': 'Chinese (Cantonese)',
  hr: 'Croatian',
  cs: 'Czech',
  da: 'Danish',
  nl: 'Dutch',
  et: 'Estonian',
  fi: 'Finnish',
  fr: 'French',
  'fr-CA': 'French (Canada)',
  de: 'German',
  el: 'Greek',
  gu: 'Gujarati',
  he: 'Hebrew',
  hi: 'Hindi',
  hu: 'Hungarian',
  id: 'Indonesian',
  it: 'Italian',
  ja: 'Japanese',
  kn: 'Kannada',
  ko: 'Korean',
  lv: 'Latvian',
  lt: 'Lithuanian',
  ms: 'Malay',
  ml: 'Malayalam',
  mr: 'Marathi',
  no: 'Norwegian',
  fa: 'Persian',
  pl: 'Polish',
  pt: 'Portuguese',
  'pt-BR': 'Portuguese (Brazil)',
  pa: 'Punjabi',
  ro: 'Romanian',
  ru: 'Russian',
  sr: 'Serbian',
  sk: 'Slovak',
  sl: 'Slovenian',
  es: 'Spanish',
  'es-419': 'Spanish (Latin America)',
  sw: 'Swahili',
  sv: 'Swedish',
  tl: 'Tagalog',
  ta: 'Tamil',
  te: 'Telugu',
  th: 'Thai',
  tr: 'Turkish',
  uk: 'Ukrainian',
  ur: 'Urdu',
  vi: 'Vietnamese',
};

export const isSupportedLanguage = (code: string): boolean =>
  Object.hasOwn(SUPPORTED_LANGUAGES, code);

/** Used when the app_config row is missing or unreadable: dictation keeps working. */
export function fallbackConfig(limits: AppConfig['limits']): AppConfig {
  return {
    limits,
    languages: ['en', 'multi'],
    enhance: { enabled: true, styles: [...ALL_STYLES] },
    defaults: { mode: 'instant', style: 'natural', language: 'en' },
    updatedAt: null,
  };
}
