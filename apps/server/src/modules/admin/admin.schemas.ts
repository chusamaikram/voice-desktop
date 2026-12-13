import { dailyUsageItemSchema } from '../me/me.schemas.js';

const UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

export const profileSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    email: { type: ['string', 'null'] },
    plan: { type: 'string' },
    disabled: { type: 'boolean' },
    createdAt: { type: 'string' },
  },
} as const;

export const userIdParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', pattern: UUID } },
} as const;

export const listUsersQuery = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, maximum: 10_000, default: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
    search: { type: 'string', maxLength: 100 },
  },
  additionalProperties: false,
} as const;

export const listUsersResponse = {
  type: 'object',
  properties: {
    items: { type: 'array', items: profileSchema },
    total: { type: 'integer' },
    page: { type: 'integer' },
    limit: { type: 'integer' },
  },
} as const;

export const userDetailResponse = {
  type: 'object',
  properties: {
    profile: profileSchema,
    usage: {
      type: 'object',
      properties: {
        todayMs: { type: 'integer' },
        dailyLimitMs: { type: 'integer' },
        days: { type: 'array', items: dailyUsageItemSchema },
      },
    },
  },
} as const;

/** Allow-list: only these fields can ever be changed by an admin. */
export const updateUserBody = {
  type: 'object',
  properties: {
    plan: { type: 'string', enum: ['free', 'pro'] },
    disabled: { type: 'boolean' },
  },
  additionalProperties: false,
} as const;

export const summaryQuery = {
  type: 'object',
  properties: { days: { type: 'integer', minimum: 1, maximum: 90, default: 14 } },
  additionalProperties: false,
} as const;

const dayTotals = {
  type: 'object',
  properties: {
    audioMs: { type: 'integer' },
    sessions: { type: 'integer' },
    activeUsers: { type: 'integer' },
    errors: { type: 'integer' },
  },
} as const;

export const summaryResponse = {
  type: 'object',
  properties: {
    today: dayTotals,
    daily: {
      type: 'array',
      items: { ...dayTotals, properties: { day: { type: 'string' }, ...dayTotals.properties } },
    },
  },
} as const;

export const userStatsResponse = {
  type: 'object',
  required: ['total', 'byPlan', 'disabled', 'signups'],
  properties: {
    total: { type: 'integer' },
    byPlan: {
      type: 'object',
      properties: { free: { type: 'integer' }, pro: { type: 'integer' } },
    },
    disabled: { type: 'integer' },
    signups: {
      type: 'array',
      items: {
        type: 'object',
        properties: { day: { type: 'string' }, count: { type: 'integer' } },
      },
    },
  },
} as const;
