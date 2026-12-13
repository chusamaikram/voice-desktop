import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositoryError } from '../users/users.repository.js';
import type { LlmProviderId, ProviderId } from './provider.catalog.js';
import type { EncryptedKey } from './key-cipher.js';

export type ProviderSettings = {
  sttProvider: 'deepgram';
  sttModel: string;
  llmEnabled: boolean;
  llmProvider: LlmProviderId;
  llmModel: string;
  customBaseUrl: string | null;
  keys: Partial<Record<ProviderId, EncryptedKey>>;
  updatedAt: string | null;
};

export interface ProvidersRepository {
  get(): Promise<ProviderSettings | null>;
  save(settings: ProviderSettings, actorId: string): Promise<ProviderSettings>;
}

type Row = {
  stt_provider: 'deepgram';
  stt_model: string;
  llm_enabled: boolean;
  llm_provider: LlmProviderId;
  llm_model: string;
  custom_base_url: string | null;
  provider_keys: Partial<Record<ProviderId, EncryptedKey>> | null;
  updated_at: string;
};

const COLUMNS =
  'stt_provider, stt_model, llm_enabled, llm_provider, llm_model, custom_base_url, provider_keys, updated_at';

const toSettings = (r: Row): ProviderSettings => ({
  sttProvider: r.stt_provider,
  sttModel: r.stt_model,
  llmEnabled: r.llm_enabled,
  llmProvider: r.llm_provider,
  llmModel: r.llm_model,
  customBaseUrl: r.custom_base_url,
  keys: r.provider_keys ?? {},
  updatedAt: r.updated_at,
});

export function createSupabaseProvidersRepository(db: SupabaseClient): ProvidersRepository {
  return {
    async get() {
      const { data, error } = await db
        .from('provider_settings')
        .select(COLUMNS)
        .eq('id', true)
        .maybeSingle<Row>();
      if (error) throw new RepositoryError(`provider_settings select failed: ${error.code}`);
      return data ? toSettings(data) : null;
    },
    async save(s, actorId) {
      const { data, error } = await db
        .from('provider_settings')
        .upsert({
          id: true,
          stt_provider: s.sttProvider,
          stt_model: s.sttModel,
          llm_enabled: s.llmEnabled,
          llm_provider: s.llmProvider,
          llm_model: s.llmModel,
          custom_base_url: s.customBaseUrl,
          provider_keys: s.keys,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        })
        .select(COLUMNS)
        .single<Row>();
      if (error) throw new RepositoryError(`provider_settings upsert failed: ${error.code}`);
      return toSettings(data);
    },
  };
}
