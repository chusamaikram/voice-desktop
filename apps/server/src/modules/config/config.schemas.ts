import { ALL_STYLES } from './config.types.js';

const langCode = { type: 'string', minLength: 1, maxLength: 20 } as const;
const style = { type: 'string', enum: [...ALL_STYLES] } as const;
const mode = { type: 'string', enum: ['instant', 'enhanced'] } as const;
const minutes = { type: 'integer', minimum: 1, maximum: 1440 } as const;
const language = {
  type: 'object',
  required: ['code', 'label'],
  properties: { code: { type: 'string' }, label: { type: 'string' } },
} as const;
const defaults = {
  type: 'object',
  required: ['mode', 'style', 'language'],
  properties: { mode, style, language: { type: 'string' } },
} as const;
const enhance = {
  type: 'object',
  required: ['enabled', 'styles'],
  properties: { enabled: { type: 'boolean' }, styles: { type: 'array', items: style } },
} as const;

/** What a signed-in user's app needs. No other users' data, only their own limit. */
export const publicConfigResponse = {
  type: 'object',
  required: ['languages', 'enhance', 'defaults', 'dailyLimitMs'],
  properties: {
    languages: { type: 'array', items: language },
    enhance,
    defaults,
    dailyLimitMs: { type: 'integer' },
  },
} as const;

export const adminConfigResponse = {
  type: 'object',
  required: ['config', 'supportedLanguages'],
  properties: {
    config: {
      type: 'object',
      required: ['limits', 'languages', 'enhance', 'defaults', 'updatedAt'],
      properties: {
        limits: {
          type: 'object',
          required: ['free', 'pro'],
          properties: {
            free: { type: 'object', properties: { dailyMinutes: { type: 'integer' } } },
            pro: { type: 'object', properties: { dailyMinutes: { type: 'integer' } } },
          },
        },
        languages: { type: 'array', items: { type: 'string' } },
        enhance,
        defaults,
        updatedAt: { type: ['string', 'null'] },
      },
    },
    supportedLanguages: { type: 'array', items: language },
  },
} as const;

/** Allow-list of editable fields; unknown fields are stripped before the handler. */
export const adminConfigPatchBody = {
  type: 'object',
  minProperties: 1,
  properties: {
    freeDailyMinutes: minutes,
    proDailyMinutes: minutes,
    languages: { type: 'array', minItems: 1, maxItems: 100, items: langCode },
    enhanceEnabled: { type: 'boolean' },
    enhanceStyles: { type: 'array', maxItems: ALL_STYLES.length, items: style },
    defaultMode: mode,
    defaultStyle: style,
    defaultLanguage: langCode,
  },
} as const;
