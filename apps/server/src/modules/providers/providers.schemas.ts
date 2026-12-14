const keyStatus = {
  type: 'object',
  required: ['source', 'last4', 'updatedAt'],
  properties: {
    source: { type: 'string', enum: ['dashboard', 'env', 'none'] },
    last4: { type: ['string', 'null'] },
    updatedAt: { type: ['string', 'null'] },
  },
} as const;

/** Response allow-list: ciphertext/iv/tag can never be serialized. */
export const providersResponse = {
  type: 'object',
  required: ['stt', 'llm', 'catalog', 'keys', 'encryptionReady', 'updatedAt'],
  properties: {
    stt: {
      type: 'object',
      properties: { provider: { type: 'string' }, model: { type: 'string' } },
    },
    llm: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        provider: { type: 'string' },
        model: { type: 'string' },
        customBaseUrl: { type: ['string', 'null'] },
      },
    },
    catalog: {
      type: 'object',
      properties: {
        stt: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              models: { type: 'array', items: { type: 'string' } },
            },
          },
        },
        llm: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              baseUrl: { type: ['string', 'null'] },
              models: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
    keys: {
      type: 'object',
      properties: {
        deepgram: keyStatus,
        groq: keyStatus,
        openai: keyStatus,
        openrouter: keyStatus,
        gemini: keyStatus,
        custom: keyStatus,
      },
    },
    encryptionReady: { type: 'boolean' },
    updatedAt: { type: ['string', 'null'] },
  },
} as const;

const providerId = { type: 'string', maxLength: 32 } as const;
const model = { type: 'string', minLength: 1, maxLength: 128 } as const;
const apiKey = { type: 'string', maxLength: 512 } as const;

export const providersPatchBody = {
  type: 'object',
  minProperties: 1,
  properties: {
    sttModel: model,
    llmEnabled: { type: 'boolean' },
    llmProvider: providerId,
    llmModel: model,
    customBaseUrl: { type: ['string', 'null'], maxLength: 300 },
    keys: { type: 'object', maxProperties: 10, additionalProperties: apiKey },
  },
} as const;

export const providersTestBody = {
  type: 'object',
  required: ['kind', 'provider', 'model'],
  properties: {
    kind: { type: 'string', enum: ['stt', 'llm'] },
    provider: providerId,
    model,
    baseUrl: { type: 'string', maxLength: 300 },
    key: apiKey,
  },
} as const;

export const providersTestResponse = {
  type: 'object',
  required: ['ok'],
  properties: { ok: { type: 'boolean' }, reason: { type: 'string' } },
} as const;
