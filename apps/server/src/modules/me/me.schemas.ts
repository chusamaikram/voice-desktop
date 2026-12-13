// JSON schemas: validate input and whitelist output (extra fields are dropped).

export const meSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    email: { type: ['string', 'null'] },
    plan: { type: 'string' },
    role: { type: 'string' },
    usage: {
      type: 'object',
      properties: {
        todayMs: { type: 'integer' },
        dailyLimitMs: { type: 'integer' },
      },
    },
  },
} as const;

export const usageQuerySchema = {
  type: 'object',
  properties: { days: { type: 'integer', minimum: 1, maximum: 90, default: 7 } },
  additionalProperties: false,
} as const;

export const dailyUsageItemSchema = {
  type: 'object',
  properties: {
    day: { type: 'string' },
    audioMs: { type: 'integer' },
    sessions: { type: 'integer' },
    outputChars: { type: 'integer' },
  },
} as const;

export const usageSchema = {
  type: 'object',
  properties: { days: { type: 'array', items: dailyUsageItemSchema } },
} as const;
