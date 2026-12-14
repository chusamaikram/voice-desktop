import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PageError } from '../components/PageError';
import {
  Badge,
  Button,
  Callout,
  Combobox,
  ConfirmDialog,
  Input,
  PageHeader,
  SecretInput,
  Section,
  Select,
  Skeleton,
  SkeletonText,
  Switch,
  useToast,
} from '../components/ui';
import { IconKey, IconMic, IconPlug, IconSparkles, IconTrash } from '../components/ui/Icons';
import { adminApi, ApiError, apiErrorText } from '../lib/api';
import { errorMessage, formatDateTime } from '../lib/format';
import {
  isEmptyPatch,
  keyStatusText,
  llmDraft,
  llmPatch,
  llmProblems,
  llmTestBody,
  sttDraft,
  sttPatch,
  sttProblems,
  sttTestBody,
  switchLlmProvider,
  type LlmDraft,
  type LlmProviderId,
  type ProviderSettings,
  type ProvidersPatch,
  type ProviderTest,
  type SttDraft,
} from '../lib/providers';
import { useApi } from '../lib/useApi';

type Block = 'stt' | 'llm';
type TestState =
  { status: 'idle' } | { status: 'running' } | { status: 'done'; ok: boolean; text: string };

const FALLBACK_LLM_LABELS: Record<LlmProviderId, string> = {
  groq: 'Groq',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  gemini: 'Google Gemini',
  custom: 'Custom (OpenAI-compatible)',
};

/** Speech-to-text and language-model providers, models and API keys. */
export function Providers() {
  const toast = useToast();
  const { data, error, reload, setData } = useApi(useCallback(() => adminApi.providers(), []));
  const [stt, setStt] = useState<SttDraft | null>(null);
  const [llm, setLlm] = useState<LlmDraft | null>(null);
  const [touched, setTouched] = useState<Record<Block, boolean>>({ stt: false, llm: false });
  const [saving, setSaving] = useState<Block | null>(null);
  const [serverError, setServerError] = useState<Record<Block, string | null>>({
    stt: null,
    llm: null,
  });
  const [tests, setTests] = useState<Record<Block, TestState>>({
    stt: { status: 'idle' },
    llm: { status: 'idle' },
  });
  const [removing, setRemoving] = useState<{
    provider: string;
    label: string;
    block: Block;
  } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  useEffect(() => {
    if (data && !stt) setStt(sttDraft(data));
    if (data && !llm) setLlm(llmDraft(data));
  }, [data, stt, llm]);

  if (error && !data) return <PageError text={error} onRetry={reload} />;

  const header = (
    <PageHeader
      title="AI Providers"
      description={
        <>
          Speech-to-text and the language model behind Enhanced mode.
          {data?.updatedAt && <> Last changed {formatDateTime(data.updatedAt)}.</>}
        </>
      }
    />
  );

  if (!data || !stt || !llm) {
    return (
      <div aria-busy="true">
        {header}
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-2xl border border-line bg-surface p-5">
              <Skeleton className="mb-4 h-5 w-48" />
              <SkeletonText lines={5} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const keysDisabled = !data.encryptionReady;
  const sttProvider = data.catalog.stt.find((c) => c.id === data.stt.provider);
  const llmEntry = data.catalog.llm.find((c) => c.id === llm.provider);
  const llmLabel = (id: string) =>
    data.catalog.llm.find((c) => c.id === id)?.label ??
    FALLBACK_LLM_LABELS[id as LlmProviderId] ??
    id;

  const sttP = sttPatch(data, stt);
  const llmP = llmPatch(data, llm);
  const sttErr = sttProblems(stt);
  const llmErr = llmProblems(llm);
  const sttDirty = !isEmptyPatch(sttP);
  const llmDirty = !isEmptyPatch(llmP);

  /** After a save the server's answer is the truth; keep the other block's unsaved edits. */
  const applySaved = (next: ProviderSettings, block: Block) => {
    setData(next);
    if (block === 'stt') {
      setStt(sttDraft(next));
      if (!llmDirty) setLlm(llmDraft(next));
    } else {
      setLlm(llmDraft(next));
      if (!sttDirty) setStt(sttDraft(next));
    }
    setTouched((t) => ({ ...t, [block]: false }));
  };

  const failText = (e: unknown) =>
    e instanceof ApiError && e.code === 'encryption_unavailable'
      ? errorMessage('encryption_unavailable')
      : apiErrorText(e);

  const save = async (block: Block) => {
    setTouched((t) => ({ ...t, [block]: true }));
    const problems = block === 'stt' ? sttErr : llmErr;
    if (Object.keys(problems).length > 0) return;
    const patch: ProvidersPatch = block === 'stt' ? sttP : llmP;
    if (isEmptyPatch(patch)) return;
    setSaving(block);
    setServerError((s) => ({ ...s, [block]: null }));
    try {
      const next = await adminApi.updateProviders(patch);
      applySaved(next, block);
      toast.success(
        block === 'stt' ? 'Speech-to-text saved' : 'Language model saved',
        patch.keys ? 'The new key is stored encrypted. It won’t be shown again.' : undefined,
      );
    } catch (e) {
      const msg = failText(e);
      setServerError((s) => ({ ...s, [block]: msg }));
      toast.error('Couldn’t save', msg);
    } finally {
      setSaving(null);
    }
  };

  const discard = (block: Block) => {
    if (block === 'stt') setStt(sttDraft(data));
    else setLlm(llmDraft(data));
    setTouched((t) => ({ ...t, [block]: false }));
    setServerError((s) => ({ ...s, [block]: null }));
  };

  const runTest = async (block: Block, body: ProviderTest) => {
    setTests((t) => ({ ...t, [block]: { status: 'running' } }));
    try {
      const r = await adminApi.testProvider(body);
      const text = r.ok ? 'Connection works.' : (r.reason ?? 'The provider rejected the request.');
      setTests((t) => ({ ...t, [block]: { status: 'done', ok: r.ok, text } }));
      if (r.ok) toast.success('Connection works', `${body.provider} · ${body.model}`);
      else toast.error('Connection failed', text);
    } catch (e) {
      const text =
        e instanceof ApiError && e.status === 429
          ? 'Too many tests. Wait a minute and try again.'
          : apiErrorText(e);
      setTests((t) => ({ ...t, [block]: { status: 'done', ok: false, text } }));
      toast.error('Couldn’t run the test', text);
    }
  };

  const removeKey = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      const next = await adminApi.updateProviders({ keys: { [removing.provider]: '' } });
      // Keep any unsaved edits; only refresh key statuses and server data.
      setData(next);
      toast.success(
        'Saved key removed',
        `${removing.label} now uses the server environment key, if set.`,
      );
      setRemoving(null);
    } catch (e) {
      toast.error('Couldn’t remove the key', failText(e));
    } finally {
      setRemoveBusy(false);
    }
  };

  const keyField = (
    block: Block,
    provider: string,
    label: string,
    value: string,
    err: string | undefined,
  ) => {
    const status = data.keys[provider];
    return (
      <div className="grid gap-2">
        <SecretInput
          label={`${label} API key`}
          placeholder={keyStatusText(status)}
          value={value}
          disabled={keysDisabled}
          maxLength={500}
          onChange={(e) => {
            const key = e.target.value;
            if (block === 'stt') setStt({ ...stt, key });
            else setLlm({ ...llm, key });
          }}
          error={touched[block] || value.length > 0 ? err : undefined}
          hint={
            keysDisabled
              ? 'Key storage is off on the server.'
              : 'Write-only: saved keys are never shown. Leave empty to keep the current key.'
          }
          leading={<IconKey size={16} />}
        />
        <div className="flex flex-wrap items-center gap-2">
          <KeyBadge source={status?.source ?? 'none'} />
          {status?.source === 'dashboard' && status.updatedAt && (
            <span className="text-xs text-fg-subtle">Saved {formatDateTime(status.updatedAt)}</span>
          )}
          {status?.source === 'dashboard' && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-danger hover:text-danger"
              icon={<IconTrash size={14} />}
              disabled={keysDisabled}
              onClick={() => setRemoving({ provider, label, block })}
            >
              Remove saved key
            </Button>
          )}
        </div>
      </div>
    );
  };

  const footer = (block: Block, dirty: boolean, test: ProviderTest, testDisabled: boolean) => (
    <>
      <div className="min-w-0 flex-1">
        <TestResult state={tests[block]} />
        {tests[block].status === 'idle' && (
          <span className="text-xs text-fg-muted">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
        )}
      </div>
      <Button
        size="sm"
        variant="secondary"
        icon={<IconPlug size={14} />}
        loading={tests[block].status === 'running'}
        disabled={testDisabled}
        onClick={() => void runTest(block, test)}
      >
        Test connection
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!dirty || saving === block}
        onClick={() => discard(block)}
      >
        Discard
      </Button>
      <Button
        size="sm"
        variant="primary"
        disabled={!dirty || (saving !== null && saving !== block)}
        loading={saving === block}
        onClick={() => void save(block)}
      >
        Save
      </Button>
    </>
  );

  return (
    <div>
      {header}

      {keysDisabled && (
        <Callout tone="warning" title="Key storage is off" className="mb-4">
          Set{' '}
          <code className="rounded bg-surface-3 px-1 font-mono text-fg">PROVIDER_KEYS_SECRET</code>{' '}
          on the server to store keys from the dashboard. Until then the server uses its environment
          keys.
        </Callout>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section
          id="stt"
          title="Speech-to-text"
          description="Turns dictated audio into text."
          icon={<IconMic size={18} />}
          actions={sttDirty ? <DirtyBadge /> : undefined}
          footer={footer('stt', sttDirty, sttTestBody(data.stt.provider, stt), !!sttErr.model)}
        >
          <div className="grid gap-4">
            <Select
              label="Provider"
              value={data.stt.provider}
              onChange={() => undefined}
              options={(data.catalog.stt.length
                ? data.catalog.stt
                : [{ id: 'deepgram', label: 'Deepgram' }]
              ).map((c) => ({ value: c.id, label: c.label }))}
              hint="More providers coming later."
            />
            <Combobox
              label="Model"
              suggestions={sttProvider?.models ?? []}
              value={stt.model}
              maxLength={200}
              placeholder="e.g. nova-3"
              onChange={(e) => setStt({ ...stt, model: e.target.value })}
              error={touched.stt || stt.model !== data.stt.model ? sttErr.model : undefined}
              hint="Pick a suggestion or type any model the provider supports."
            />
            {keyField(
              'stt',
              data.stt.provider,
              sttProvider?.label ?? 'Deepgram',
              stt.key,
              sttErr.key,
            )}
            {serverError.stt && (
              <Callout tone="danger" title="The server refused this change">
                {serverError.stt}
              </Callout>
            )}
          </div>
        </Section>

        <Section
          id="llm"
          title="Language model"
          description="Cleans up text in Enhanced mode."
          icon={<IconSparkles size={18} />}
          actions={llmDirty ? <DirtyBadge /> : undefined}
          footer={footer('llm', llmDirty, llmTestBody(llm), !!llmErr.model || !!llmErr.baseUrl)}
        >
          <div className="grid gap-4">
            <Switch
              label="Use a language model"
              description="Off disables AI clean-up, whatever the Enhanced mode setting."
              checked={llm.enabled}
              onCheckedChange={(enabled) => setLlm({ ...llm, enabled })}
            />
            <div className={llm.enabled ? 'grid gap-4' : 'grid gap-4 opacity-60'}>
              <Select
                label="Provider"
                value={llm.provider}
                onChange={(e) =>
                  setLlm(switchLlmProvider(llm, e.target.value as LlmProviderId, data.catalog.llm))
                }
                options={(data.catalog.llm.length
                  ? data.catalog.llm.map((c) => c.id)
                  : (Object.keys(FALLBACK_LLM_LABELS) as LlmProviderId[])
                ).map((id) => ({ value: id, label: llmLabel(id) }))}
                hint={llmEntry?.baseUrl ? `Endpoint: ${llmEntry.baseUrl}` : undefined}
              />
              {llm.provider === 'custom' && (
                <Input
                  label="Base URL"
                  type="url"
                  inputMode="url"
                  placeholder="https://api.example.com/v1"
                  spellCheck={false}
                  maxLength={500}
                  value={llm.customBaseUrl}
                  onChange={(e) => setLlm({ ...llm, customBaseUrl: e.target.value })}
                  error={touched.llm || llm.customBaseUrl ? llmErr.baseUrl : undefined}
                  hint="An OpenAI-compatible endpoint. Must use https://."
                />
              )}
              <Combobox
                label="Model"
                suggestions={llmEntry?.models ?? []}
                value={llm.model}
                maxLength={200}
                placeholder={llm.provider === 'custom' ? 'Model name' : 'Pick or type a model'}
                onChange={(e) => setLlm({ ...llm, model: e.target.value })}
                error={touched.llm || llm.model !== data.llm.model ? llmErr.model : undefined}
                hint="Suggestions are a starting point; any model the provider serves works."
              />
              {keyField('llm', llm.provider, llmLabel(llm.provider), llm.key, llmErr.key)}
            </div>
            {serverError.llm && (
              <Callout tone="danger" title="The server refused this change">
                {serverError.llm}
              </Callout>
            )}
          </div>
        </Section>
      </div>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => void removeKey()}
        busy={removeBusy}
        variant="danger"
        title="Remove the saved key?"
        description={
          removing && (
            <>
              The {removing.label} key stored in the dashboard is deleted. The server then uses its
              environment key, if one is set; otherwise {removing.label} stops working.
            </>
          )
        }
        confirmLabel="Remove key"
      />
    </div>
  );
}

function DirtyBadge() {
  return (
    <Badge tone="warning" dot>
      Unsaved
    </Badge>
  );
}

function KeyBadge({ source }: { source: 'dashboard' | 'env' | 'none' }): ReactNode {
  if (source === 'dashboard')
    return (
      <Badge tone="success" dot>
        Dashboard key
      </Badge>
    );
  if (source === 'env')
    return (
      <Badge tone="info" dot>
        Environment key
      </Badge>
    );
  return (
    <Badge tone="warning" dot>
      No key
    </Badge>
  );
}

function TestResult({ state }: { state: TestState }) {
  return (
    <p aria-live="polite" className="text-xs">
      {state.status === 'running' && <span className="text-fg-muted">Testing…</span>}
      {state.status === 'done' && (
        <span className={state.ok ? 'text-success' : 'text-danger'}>
          {state.ok ? '✓ ' : '✕ '}
          {state.text}
        </span>
      )}
    </p>
  );
}
