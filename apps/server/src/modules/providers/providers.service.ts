import type { FastifyBaseLogger } from 'fastify';
import { AppError } from '../../lib/errors.js';
import type { Enhancer } from '../enhance/enhance.types.js';
import type { OpenAiCompatibleOptions } from '../enhance/providers/openai-compatible.js';
import { chatCompletionsUrl } from '../enhance/providers/openai-compatible.js';
import type { SttUpstreamFactory } from '../stt/stt.types.js';
import type { KeyCipher } from './key-cipher.js';
import {
  API_KEY_RE,
  isProviderId,
  LLM_MODEL_RE,
  LLM_PROVIDERS,
  llmProvider,
  PROVIDER_IDS,
  STT_MODEL_RE,
  STT_PROVIDERS,
  type ProviderId,
} from './provider.catalog.js';
import type { ProviderSettings, ProvidersRepository } from './providers.repository.js';
import { assertPublicHost, checkBaseUrl, defaultLookup, type Lookup } from './safe-url.js';

export type DictationProviders = { upstreamFactory: SttUpstreamFactory; enhancer: Enhancer | null };

/** Env settings: the fallback whenever the dashboard has none. */
export type EnvProviders = {
  deepgram: { apiKey: string | null; model: string };
  groq: { apiKey: string | null; model: string };
};

export type ProvidersPatch = {
  sttModel?: string;
  llmEnabled?: boolean;
  llmProvider?: string;
  llmModel?: string;
  customBaseUrl?: string | null;
  keys?: Record<string, string>;
};

export type TestInput = {
  kind: 'stt' | 'llm';
  provider: string;
  model: string;
  baseUrl?: string;
  key?: string;
};
export type TestResult = { ok: boolean; reason?: string };

export type KeyStatus = {
  source: 'dashboard' | 'env' | 'none';
  last4: string | null;
  updatedAt: string | null;
};

export type ProvidersDeps = {
  repo: ProvidersRepository;
  env: EnvProviders;
  cipher: KeyCipher | null;
  /** Used as-is while the dashboard has no settings (and on read errors). */
  fallback: DictationProviders;
  buildStt: (apiKey: string, model: string) => SttUpstreamFactory;
  buildLlm: (opts: OpenAiCompatibleOptions) => Enhancer;
  fetchImpl?: typeof fetch;
  lookup?: Lookup;
  cacheMs?: number;
  now?: () => number;
};

const DEEPGRAM_KEY_CHECK = 'https://api.deepgram.com/v1/projects';
const TEST_TIMEOUT_MS = 8000;

const invalid = (detail: string) => new AppError(400, 'invalid_config', detail, detail);

export function createProvidersService(deps: ProvidersDeps) {
  const cacheMs = deps.cacheMs ?? 30_000;
  const now = deps.now ?? Date.now;
  const doFetch = deps.fetchImpl ?? fetch;
  const lookup = deps.lookup ?? defaultLookup;
  let cached: { at: number; runtime: DictationProviders } | null = null;

  /** What's in effect when no row exists: mirrors the env settings. */
  const envBase = (): ProviderSettings => ({
    sttProvider: 'deepgram',
    sttModel: deps.env.deepgram.model,
    llmEnabled: deps.env.groq.apiKey !== null,
    llmProvider: 'groq',
    llmModel: deps.env.groq.model,
    customBaseUrl: null,
    keys: {},
    updatedAt: null,
  });

  const envKey = (id: ProviderId): string | null =>
    id === 'deepgram' ? deps.env.deepgram.apiKey : id === 'groq' ? deps.env.groq.apiKey : null;

  /** Dashboard key (decrypted), else env key, else null. Never logged. */
  function keyFor(s: ProviderSettings, id: ProviderId, log?: FastifyBaseLogger): string | null {
    const stored = s.keys[id];
    if (stored && deps.cipher) {
      try {
        return deps.cipher.decrypt(id, stored);
      } catch {
        log?.error({ provider: id }, 'stored provider key could not be decrypted; using env');
      }
    }
    return envKey(id);
  }

  function build(s: ProviderSettings, log: FastifyBaseLogger): DictationProviders {
    const sttKey = keyFor(s, 'deepgram', log);
    const upstreamFactory = sttKey
      ? deps.buildStt(sttKey, s.sttModel)
      : deps.fallback.upstreamFactory;

    let enhancer: Enhancer | null = null;
    const p = llmProvider(s.llmProvider);
    if (s.llmEnabled && p) {
      const baseUrl = p.baseUrl ?? s.customBaseUrl;
      const apiKey = keyFor(s, p.id, log);
      if (baseUrl && apiKey) {
        enhancer = deps.buildLlm({
          label: p.id,
          baseUrl,
          apiKey,
          model: s.llmModel,
          tokenParam: p.tokenParam,
          ...(deps.fetchImpl && { fetchImpl: deps.fetchImpl }),
          ...(!p.baseUrl && { beforeRequest: () => assertPublicHost(baseUrl, lookup) }),
        });
      } else {
        log.warn({ provider: p.id }, 'enhancement provider has no key or URL; enhancement off');
      }
    }
    return { upstreamFactory, enhancer };
  }

  function view(s: ProviderSettings | null) {
    const eff = s ?? envBase();
    const keys = {} as Record<ProviderId, KeyStatus>;
    for (const id of PROVIDER_IDS) {
      const stored = eff.keys[id];
      keys[id] = stored
        ? { source: 'dashboard', last4: stored.last4, updatedAt: stored.updatedAt }
        : { source: envKey(id) ? 'env' : 'none', last4: null, updatedAt: null };
    }
    return {
      stt: { provider: eff.sttProvider, model: eff.sttModel },
      llm: {
        enabled: eff.llmEnabled,
        provider: eff.llmProvider,
        model: eff.llmModel,
        customBaseUrl: eff.customBaseUrl,
      },
      catalog: {
        stt: STT_PROVIDERS,
        llm: LLM_PROVIDERS.map(({ id, label, baseUrl, models }) => ({
          id,
          label,
          baseUrl,
          models,
        })),
      },
      keys,
      encryptionReady: deps.cipher !== null,
      updatedAt: eff.updatedAt,
    };
  }

  return {
    /** Providers for the next dictation. Cached briefly; never throws. */
    async runtime(log: FastifyBaseLogger): Promise<DictationProviders> {
      if (cached && now() - cached.at < cacheMs) return cached.runtime;
      let runtime = deps.fallback;
      try {
        const row = await deps.repo.get();
        if (row) runtime = build(row, log);
      } catch (err) {
        log.error(
          { err: err instanceof Error ? err.message : 'unknown' },
          'provider settings load failed; using env providers',
        );
      }
      cached = { at: now(), runtime };
      return runtime;
    },

    async adminView() {
      return view(await deps.repo.get());
    },

    async update(actorId: string, patch: ProvidersPatch, log: FastifyBaseLogger) {
      const keyEntries = Object.entries(patch.keys ?? {});
      if (
        Object.keys(patch).length === 0 ||
        (patch.keys && Object.keys(patch).length === 1 && keyEntries.length === 0)
      ) {
        throw invalid('No changes');
      }
      if (keyEntries.some(([, v]) => v !== '') && !deps.cipher) {
        throw new AppError(409, 'encryption_unavailable');
      }
      const current = (await deps.repo.get()) ?? envBase();
      const next: ProviderSettings = { ...current, keys: { ...current.keys } };

      if (patch.sttModel !== undefined) {
        if (!STT_MODEL_RE.test(patch.sttModel)) throw invalid('Invalid speech-to-text model name');
        next.sttModel = patch.sttModel;
      }
      if (patch.llmEnabled !== undefined) next.llmEnabled = patch.llmEnabled;
      if (patch.llmProvider !== undefined) {
        const p = llmProvider(patch.llmProvider);
        if (!p) throw invalid('Unknown LLM provider');
        next.llmProvider = p.id;
      }
      if (patch.llmModel !== undefined) {
        if (!LLM_MODEL_RE.test(patch.llmModel)) throw invalid('Invalid model name');
        next.llmModel = patch.llmModel;
      }
      if (patch.customBaseUrl !== undefined) {
        if (patch.customBaseUrl === null || patch.customBaseUrl.trim() === '') {
          next.customBaseUrl = null;
        } else {
          const checked = checkBaseUrl(patch.customBaseUrl);
          if ('error' in checked) throw invalid(checked.error);
          next.customBaseUrl = checked.url;
        }
      }
      const keys = new Map(Object.entries(next.keys));
      for (const [id, value] of keyEntries) {
        if (!isProviderId(id)) throw invalid('Unknown provider for API key');
        if (value === '') {
          keys.delete(id); // back to the env key, if any
          continue;
        }
        if (!API_KEY_RE.test(value)) throw invalid('That API key doesn’t look valid');
        // cipher is non-null here: checked above when any non-empty key is sent.
        if (deps.cipher) keys.set(id, deps.cipher.encrypt(id, value));
      }
      next.keys = Object.fromEntries(keys);

      const p = llmProvider(next.llmProvider);
      if (next.llmEnabled && p) {
        if (p.id === 'custom') {
          if (!next.customBaseUrl) throw invalid('Add the base URL for the custom provider');
          try {
            await assertPublicHost(next.customBaseUrl, lookup);
          } catch {
            throw invalid('The base URL must point to a public internet host');
          }
        }
        if (!next.keys[p.id] && !envKey(p.id)) {
          throw invalid(`Add an API key for ${p.label} first`);
        }
      }

      const saved = await deps.repo.save(next, actorId);
      cached = null;
      log.info(
        {
          audit: 'admin.providers.update',
          actorId,
          fields: Object.keys(patch).filter((k) => k !== 'keys'),
          keysChanged: keyEntries.map(([id]) => id),
        },
        'admin action',
      );
      return view(saved);
    },

    /** One cheap real call to check a key/model. Never echoes the provider's response. */
    async test(input: TestInput, log: FastifyBaseLogger): Promise<TestResult> {
      if (!isProviderId(input.provider)) throw invalid('Unknown provider');
      const id = input.provider;
      if (input.key !== undefined && !API_KEY_RE.test(input.key)) {
        throw invalid('That API key doesn’t look valid');
      }
      const row = (await deps.repo.get()) ?? envBase();
      const key = input.key ?? keyFor(row, id, log);
      if (!key) return { ok: false, reason: 'No API key saved for this provider' };

      let url: string;
      let init: RequestInit;
      if (input.kind === 'stt') {
        if (id !== 'deepgram') throw invalid('Unknown speech-to-text provider');
        if (!STT_MODEL_RE.test(input.model)) throw invalid('Invalid speech-to-text model name');
        url = DEEPGRAM_KEY_CHECK;
        init = { method: 'GET', headers: { Authorization: `Token ${key}` } };
      } else {
        const p = llmProvider(id);
        if (!p) throw invalid('Unknown LLM provider');
        if (!LLM_MODEL_RE.test(input.model)) throw invalid('Invalid model name');
        let baseUrl = p.baseUrl;
        if (!baseUrl) {
          const raw = input.baseUrl ?? row.customBaseUrl;
          if (!raw) return { ok: false, reason: 'Add the base URL first' };
          const checked = checkBaseUrl(raw);
          if ('error' in checked) throw invalid(checked.error);
          try {
            await assertPublicHost(checked.url, lookup);
          } catch {
            return { ok: false, reason: 'The base URL must point to a public internet host' };
          }
          baseUrl = checked.url;
        }
        url = chatCompletionsUrl(baseUrl);
        init = {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: input.model,
            messages: [{ role: 'user', content: 'Reply with OK.' }],
            [p.tokenParam]: 16,
          }),
        };
      }

      let status: number;
      try {
        const res = await doFetch(url, {
          ...init,
          redirect: 'error',
          signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
        });
        status = res.status;
        await res.body?.cancel().catch(() => undefined);
      } catch {
        log.info({ provider: id, ok: false }, 'provider test: unreachable');
        return { ok: false, reason: 'Couldn’t reach the provider' };
      }
      log.info({ provider: id, status }, 'provider test');
      if (status >= 200 && status < 300) return { ok: true };
      if (status === 401 || status === 403)
        return { ok: false, reason: 'The provider rejected this API key' };
      if (status === 404) return { ok: false, reason: 'Model or endpoint not found' };
      if (status === 400 || status === 422) {
        return { ok: false, reason: 'The provider rejected the request; check the model name' };
      }
      if (status === 429)
        return { ok: false, reason: 'Rate limited by the provider; try again shortly' };
      return { ok: false, reason: `The provider returned an error (${status})` };
    },
  };
}

export type ProvidersService = ReturnType<typeof createProvidersService>;
