import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PageError } from '../components/PageError';
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Input,
  NumberInput,
  PageHeader,
  Section,
  Select,
  Skeleton,
  SkeletonText,
  Switch,
  useToast,
} from '../components/ui';
import {
  IconCompass,
  IconMic,
  IconSearch,
  IconSliders,
  IconSparkles,
} from '../components/ui/Icons';
import { adminApi, apiErrorText } from '../lib/api';
import {
  BLOCK_FIELDS,
  blockNotes,
  blockPatch,
  blockProblem,
  describeChanges,
  diffConfig,
  rebaseDraft,
  sideChanges,
  STYLES,
  toDraft,
  toggle,
  type ConfigBlock,
  type ConfigDraft,
  type Style,
} from '../lib/config';
import { formatDateTime } from '../lib/format';
import { useApi } from '../lib/useApi';
import { minutesProblem } from '../lib/validation';

const STYLE_LABELS: Record<Style, string> = {
  natural: 'Natural',
  professional: 'Professional',
  casual: 'Casual',
  email: 'Email',
};

const BLOCK_NAMES: Record<ConfigBlock, string> = {
  limits: 'Daily limits',
  languages: 'Languages',
  enhance: 'Enhanced mode',
  defaults: 'New-user defaults',
};

/** App-wide settings, saved one card at a time. Users get changes within ~30 s. */
export function Configuration() {
  const toast = useToast();
  const { data, error, reload, setData } = useApi(useCallback(() => adminApi.config(), []));
  const saved = useMemo(() => (data ? toDraft(data.config) : null), [data]);
  const [draft, setDraft] = useState<ConfigDraft | null>(null);
  const [saving, setSaving] = useState<ConfigBlock | null>(null);
  const [errors, setErrors] = useState<Partial<Record<ConfigBlock, string>>>({});
  const [filter, setFilter] = useState('');

  // First load only; later saves rebase the draft themselves.
  useEffect(() => {
    if (saved && !draft) setDraft(saved);
  }, [saved, draft]);

  const anyDirty = !!saved && !!draft && Object.keys(diffConfig(saved, draft)).length > 0;
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  if (error && !data) return <PageError text={error} onRetry={reload} />;

  const header = (
    <PageHeader
      title="Configuration"
      description={
        <>
          Applies to every desktop app user within about 30 seconds.
          {data?.config.updatedAt && <> Last changed {formatDateTime(data.config.updatedAt)}.</>}
        </>
      }
    />
  );

  if (!data || !saved || !draft) {
    return (
      <div aria-busy="true">
        {header}
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border border-line bg-surface p-5">
              <Skeleton className="mb-4 h-5 w-40" />
              <SkeletonText lines={3} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const languages = data.supportedLanguages;
  const allCodes = languages.map((l) => l.code);
  const set = (p: Partial<ConfigDraft>) => setDraft({ ...draft, ...p });

  const save = async (block: ConfigBlock) => {
    const patch = blockPatch(saved, draft, block);
    if (Object.keys(patch).length === 0) return;
    setSaving(block);
    setErrors((e) => ({ ...e, [block]: undefined }));
    try {
      const next = await adminApi.updateConfig(patch);
      const newSaved = toDraft(next.config);
      // Anything the server changed outside this block (e.g. a moved default).
      setDraft(rebaseDraft(saved, newSaved, draft, block));
      setData(next);
      toast.success(`${BLOCK_NAMES[block]} saved`, 'Users get the change within 30 seconds.');
      const moved = describeChanges(sideChanges(saved, newSaved, block), languages);
      if (moved.length) toast.info('The server also updated', moved.join(' · '));
    } catch (e) {
      const msg = apiErrorText(e);
      setErrors((x) => ({ ...x, [block]: msg }));
      toast.error(`Couldn’t save ${BLOCK_NAMES[block].toLowerCase()}`, msg);
    } finally {
      setSaving(null);
    }
  };

  const discard = (block: ConfigBlock) => {
    const reset: Record<string, unknown> = {};
    for (const k of BLOCK_FIELDS[block]) {
      const v = saved[k];
      reset[k] = Array.isArray(v) ? [...v] : v;
    }
    setDraft({ ...draft, ...(reset as Partial<ConfigDraft>) });
    setErrors((e) => ({ ...e, [block]: undefined }));
  };

  const block = (
    id: ConfigBlock,
    props: { description: string; icon: ReactNode; children: ReactNode; showProblem?: boolean },
  ) => {
    const dirty = Object.keys(blockPatch(saved, draft, id)).length > 0;
    const problem = blockProblem(id, draft, saved);
    const notes = dirty ? blockNotes(id, draft, saved, languages) : [];
    const serverError = errors[id];
    return (
      <Section
        id={`block-${id}`}
        title={BLOCK_NAMES[id]}
        description={props.description}
        icon={props.icon}
        actions={
          dirty ? (
            <Badge tone="warning" dot>
              Unsaved
            </Badge>
          ) : undefined
        }
        footer={
          <>
            <div className="min-w-0 flex-1 text-xs" aria-live="polite">
              {dirty && problem && props.showProblem !== false ? (
                <span className="text-danger">{problem}</span>
              ) : dirty ? (
                <span className="text-fg-muted">Unsaved changes</span>
              ) : (
                <span className="text-fg-subtle">All changes saved</span>
              )}
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={!dirty || saving === id}
              onClick={() => discard(id)}
            >
              Discard
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty || !!problem || (saving !== null && saving !== id)}
              loading={saving === id}
              onClick={() => void save(id)}
            >
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {props.children}
          {notes.map((n) => (
            <Callout key={n} tone="info">
              {n}
            </Callout>
          ))}
          {serverError && (
            <Callout tone="danger" title="The server refused this change">
              {serverError}
            </Callout>
          )}
        </div>
      </Section>
    );
  };

  const q = filter.trim().toLowerCase();
  const shown = languages.filter((l) => `${l.label} ${l.code}`.toLowerCase().includes(q));
  const shownCodes = shown.map((l) => l.code);
  const enabledLanguages = languages.filter((l) => saved.languages.includes(l.code));
  const styleOptions = saved.enhanceStyles.length ? saved.enhanceStyles : [...STYLES];

  return (
    <div>
      {header}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {block('limits', {
          description: 'Minutes of audio per user per day. Resets at 00:00 UTC.',
          icon: <IconMic size={18} />,
          showProblem: false,
          children: (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberInput
                label="Free plan"
                unit="min/day"
                min={1}
                max={1440}
                step={1}
                value={draft.freeDailyMinutes}
                onValueChange={(v) => set({ freeDailyMinutes: v })}
                error={minutesProblem(draft.freeDailyMinutes, 'Free')}
              />
              <NumberInput
                label="Pro plan"
                unit="min/day"
                min={1}
                max={1440}
                step={1}
                value={draft.proDailyMinutes}
                onValueChange={(v) => set({ proDailyMinutes: v })}
                error={minutesProblem(draft.proDailyMinutes, 'Pro')}
              />
            </div>
          ),
        })}

        {block('enhance', {
          description: 'AI clean-up after dictation. Off means Instant only.',
          icon: <IconSparkles size={18} />,
          children: (
            <>
              <Switch
                label="Allow Enhanced mode"
                description="Users can choose AI-polished text."
                checked={draft.enhanceEnabled}
                onCheckedChange={(v) => set({ enhanceEnabled: v })}
              />
              <fieldset disabled={!draft.enhanceEnabled} className="grid gap-1 disabled:opacity-50">
                <legend className="mb-1 text-sm font-medium text-fg">Styles users can pick</legend>
                <div className="grid grid-cols-2 gap-x-4">
                  {STYLES.map((s) => (
                    <Checkbox
                      key={s}
                      label={STYLE_LABELS[s]}
                      checked={draft.enhanceStyles.includes(s)}
                      onChange={() =>
                        set({ enhanceStyles: toggle(draft.enhanceStyles, s, STYLES) })
                      }
                    />
                  ))}
                </div>
              </fieldset>
            </>
          ),
        })}

        {block('languages', {
          description: 'Users pick their dictation language from these.',
          icon: <IconCompass size={18} />,
          children: (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <Input
                  label="Filter languages"
                  hideLabel
                  type="search"
                  className="min-w-48 flex-1"
                  placeholder="Filter languages"
                  leading={<IconSearch size={16} />}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      set({
                        languages: allCodes.filter(
                          (c) => draft.languages.includes(c) || shownCodes.includes(c),
                        ),
                      })
                    }
                  >
                    {q ? 'Select shown' : 'Select all'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      set({ languages: draft.languages.filter((c) => !shownCodes.includes(c)) })
                    }
                  >
                    {q ? 'Clear shown' : 'Select none'}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-fg-muted" aria-live="polite">
                {draft.languages.length} of {languages.length} enabled
                {q && ` · ${shown.length} shown`}
              </p>
              <div className="grid max-h-72 grid-cols-1 gap-x-4 overflow-y-auto rounded-xl border border-line bg-canvas/40 px-3 py-2 sm:grid-cols-2">
                {shown.map((l) => (
                  <Checkbox
                    key={l.code}
                    label={
                      <>
                        {l.label} <span className="text-xs text-fg-subtle">{l.code}</span>
                      </>
                    }
                    checked={draft.languages.includes(l.code)}
                    onChange={() => set({ languages: toggle(draft.languages, l.code, allCodes) })}
                  />
                ))}
                {shown.length === 0 && (
                  <p className="py-2 text-sm text-fg-muted">No language matches.</p>
                )}
              </div>
            </>
          ),
        })}

        {block('defaults', {
          description: 'Used for new users, and when a user’s choice gets turned off.',
          icon: <IconSliders size={18} />,
          children: (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Select
                  label="Mode"
                  value={draft.defaultMode}
                  onChange={(v) => set({ defaultMode: v })}
                  options={[
                    { value: 'instant', label: 'Instant' },
                    { value: 'enhanced', label: 'Enhanced', disabled: !saved.enhanceEnabled },
                  ]}
                />
                <Select
                  label="Style"
                  value={draft.defaultStyle}
                  onChange={(v) => set({ defaultStyle: v })}
                  options={styleOptions.map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
                />
                <Select
                  label="Language"
                  value={draft.defaultLanguage}
                  onChange={(v) => set({ defaultLanguage: v })}
                  searchable={enabledLanguages.length > 8}
                  searchLabel="Filter languages"
                  options={enabledLanguages.map((l) => ({ value: l.code, label: l.label }))}
                />
              </div>
              <p className="text-xs text-fg-muted">
                Choices come from the saved Languages and Enhanced mode settings.
              </p>
            </>
          ),
        })}
      </div>
    </div>
  );
}
