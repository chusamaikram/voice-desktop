import { httpsUrlProblem } from './validation';

export type LlmProviderId = 'groq' | 'openai' | 'openrouter' | 'gemini' | 'custom';
export type KeySource = 'dashboard' | 'env' | 'none';
export type KeyStatus = { source: KeySource; last4: string | null; updatedAt: string | null };
export type CatalogEntry = { id: string; label: string; models: string[] };
export type LlmCatalogEntry = CatalogEntry & { baseUrl: string | null };

export type ProviderSettings = {
  stt: { provider: 'deepgram'; model: string };
  llm: { enabled: boolean; provider: LlmProviderId; model: string; customBaseUrl: string | null };
  catalog: { stt: CatalogEntry[]; llm: LlmCatalogEntry[] };
  keys: Record<string, KeyStatus>;
  encryptionReady: boolean;
  updatedAt: string | null;
};

export type ProvidersPatch = {
  sttModel?: string;
  llmEnabled?: boolean;
  llmProvider?: string;
  llmModel?: string;
  customBaseUrl?: string | null;
  /** '' removes the stored key (the server falls back to its environment key). */
  keys?: Record<string, string>;
};

export type ProviderTest = {
  kind: 'stt' | 'llm';
  provider: string;
  model: string;
  baseUrl?: string;
  key?: string;
};
export type ProviderTestResult = { ok: boolean; reason?: string };

/** Placeholder text for a write-only key field. */
export function keyStatusText(k: KeyStatus | undefined): string {
  if (!k || k.source === 'none') return 'Not set';
  if (k.source === 'env') return 'Using server environment key';
  return k.last4 ? `Saved in dashboard · ends in …${k.last4}` : 'Saved in dashboard';
}

export const MODEL_MAX = 200;
export const KEY_MAX = 500;

function modelProblem(model: string): string | null {
  const m = model.trim();
  if (!m) return 'Enter a model.';
  if (m.length > MODEL_MAX) return `Model names are at most ${MODEL_MAX} characters.`;
  if (/\s/.test(m)) return 'Model names can’t contain spaces.';
  return null;
}

function keyProblem(key: string): string | null {
  if (!key) return null;
  if (key.length > KEY_MAX) return 'That key is too long.';
  if (/\s/.test(key)) return 'Keys can’t contain spaces.';
  return null;
}

// ---- Speech to text -------------------------------------------------------

export type SttDraft = { model: string; key: string };
export const sttDraft = (s: ProviderSettings): SttDraft => ({ model: s.stt.model, key: '' });

export function sttPatch(s: ProviderSettings, d: SttDraft): ProvidersPatch {
  const patch: ProvidersPatch = {};
  if (d.model.trim() !== s.stt.model) patch.sttModel = d.model.trim();
  if (d.key) patch.keys = { [s.stt.provider]: d.key.trim() };
  return patch;
}

export function sttProblems(d: SttDraft): { model?: string; key?: string } {
  const out: { model?: string; key?: string } = {};
  const m = modelProblem(d.model);
  if (m) out.model = m;
  const k = keyProblem(d.key.trim());
  if (k) out.key = k;
  return out;
}

// ---- Language model ------------------------------------------------------

export type LlmDraft = {
  enabled: boolean;
  provider: LlmProviderId;
  model: string;
  customBaseUrl: string;
  key: string;
};

export const llmDraft = (s: ProviderSettings): LlmDraft => ({
  enabled: s.llm.enabled,
  provider: s.llm.provider,
  model: s.llm.model,
  customBaseUrl: s.llm.customBaseUrl ?? '',
  key: '',
});

/** Switching provider: keep the model if the new provider suggests it, else take its first. */
export function switchLlmProvider(
  d: LlmDraft,
  provider: LlmProviderId,
  catalog: LlmCatalogEntry[],
): LlmDraft {
  const models = catalog.find((c) => c.id === provider)?.models ?? [];
  const model = models.includes(d.model) ? d.model : (models[0] ?? '');
  return { ...d, provider, model, key: '' };
}

export function llmPatch(s: ProviderSettings, d: LlmDraft): ProvidersPatch {
  const patch: ProvidersPatch = {};
  if (d.enabled !== s.llm.enabled) patch.llmEnabled = d.enabled;
  if (d.provider !== s.llm.provider) patch.llmProvider = d.provider;
  if (d.model.trim() !== s.llm.model) patch.llmModel = d.model.trim();
  if (d.provider === 'custom') {
    const url = d.customBaseUrl.trim();
    if (url !== (s.llm.customBaseUrl ?? '')) patch.customBaseUrl = url || null;
  }
  if (d.key) patch.keys = { [d.provider]: d.key.trim() };
  return patch;
}

export function llmProblems(d: LlmDraft): { model?: string; baseUrl?: string; key?: string } {
  const out: { model?: string; baseUrl?: string; key?: string } = {};
  const m = modelProblem(d.model);
  if (m) out.model = m;
  if (d.provider === 'custom') {
    const u = httpsUrlProblem(d.customBaseUrl);
    if (u) out.baseUrl = u;
  }
  const k = keyProblem(d.key.trim());
  if (k) out.key = k;
  return out;
}

export const isEmptyPatch = (p: ProvidersPatch) => Object.keys(p).length === 0;

/** Body for "Test connection": the typed key if any, otherwise the server uses its own. */
export function llmTestBody(d: LlmDraft): ProviderTest {
  const body: ProviderTest = { kind: 'llm', provider: d.provider, model: d.model.trim() };
  if (d.provider === 'custom') body.baseUrl = d.customBaseUrl.trim();
  if (d.key.trim()) body.key = d.key.trim();
  return body;
}

export function sttTestBody(provider: string, d: SttDraft): ProviderTest {
  const body: ProviderTest = { kind: 'stt', provider, model: d.model.trim() };
  if (d.key.trim()) body.key = d.key.trim();
  return body;
}
