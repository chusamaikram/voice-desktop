import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorNote } from '../components/Layout';
import { adminApi, ApiError } from '../lib/api';
import {
  describeChanges,
  diffConfig,
  draftProblem,
  STYLES,
  toDraft,
  toggle,
  type ConfigDraft,
  type Mode,
  type Style,
} from '../lib/config';
import { errorMessage } from '../lib/format';
import { useApi } from '../lib/useApi';

const STYLE_LABELS: Record<Style, string> = {
  natural: 'Natural',
  professional: 'Professional',
  casual: 'Casual',
  email: 'Email',
};

/** App-wide settings. Every change applies to all users within ~30 s. */
export function Settings() {
  const { data, error, reload } = useApi(useCallback(() => adminApi.config(), []));
  const saved = useMemo(() => (data ? toDraft(data.config) : null), [data]);
  const [draft, setDraft] = useState<ConfigDraft | null>(null);
  const [filter, setFilter] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);

  useEffect(() => setDraft(saved), [saved]);

  if (error) return <ErrorNote text={error} />;
  if (!data || !saved || !draft) return <p className="text-sm text-white/50">Loading…</p>;

  const languages = data.supportedLanguages;
  const patch = diffConfig(saved, draft);
  const changes = describeChanges(patch, languages);
  const problem = draftProblem(draft);
  const set = (p: Partial<ConfigDraft>) => {
    setDraft({ ...draft, ...p });
    setConfirming(false);
    setSavedNote(false);
  };
  const shown = languages.filter((l) =>
    `${l.label} ${l.code}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const allCodes = languages.map((l) => l.code);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await adminApi.updateConfig(patch);
      setConfirming(false);
      setSavedNote(true);
      reload();
    } catch (e) {
      setSaveError(
        e instanceof ApiError ? (e.detail ?? errorMessage(e.code)) : errorMessage('error'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 pb-24">
      <div>
        <h1 className="text-lg font-semibold">Settings</h1>
        <p className="text-sm text-white/50">
          Apply to every user of the desktop app, within about 30 seconds.
          {data.config.updatedAt &&
            ` Last changed ${new Date(data.config.updatedAt).toLocaleString('en-US')}.`}
        </p>
      </div>

      <Section
        title="Daily dictation limit"
        hint="Minutes of audio per user per day. Resets 00:00 UTC."
      >
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <MinutesField
            label="Free plan"
            value={draft.freeDailyMinutes}
            onChange={(v) => set({ freeDailyMinutes: v })}
          />
          <MinutesField
            label="Pro plan"
            value={draft.proDailyMinutes}
            onChange={(v) => set({ proDailyMinutes: v })}
          />
        </div>
      </Section>

      <Section
        title="Languages"
        hint={`${draft.languages.length} enabled. Users pick from these in the app.`}
      >
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter languages"
          aria-label="Filter languages"
          className="mb-3 w-full rounded-lg bg-white/5 px-3 py-2 text-sm outline-none ring-1 ring-white/10 focus:ring-white/30 sm:max-w-xs"
        />
        <div className="grid max-h-72 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto pr-2 sm:grid-cols-3">
          {shown.map((l) => (
            <label key={l.code} className="flex items-center gap-2 py-1 text-sm">
              <input
                type="checkbox"
                checked={draft.languages.includes(l.code)}
                onChange={() => set({ languages: toggle(draft.languages, l.code, allCodes) })}
              />
              <span>{l.label}</span>
              <span className="text-xs text-white/30">{l.code}</span>
            </label>
          ))}
          {shown.length === 0 && <p className="text-sm text-white/40">No match.</p>}
        </div>
      </Section>

      <Section title="Enhanced mode" hint="AI clean-up after dictation. Off = Instant only.">
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.enhanceEnabled}
            onChange={(e) =>
              set({
                enhanceEnabled: e.target.checked,
                ...(!e.target.checked && { defaultMode: 'instant' as Mode }),
              })
            }
          />
          Allow Enhanced mode
        </label>
        <fieldset
          disabled={!draft.enhanceEnabled}
          className="flex flex-wrap gap-4 disabled:opacity-40"
        >
          <legend className="mb-1 text-xs text-white/50">Styles users can pick</legend>
          {STYLES.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.enhanceStyles.includes(s)}
                onChange={() => set({ enhanceStyles: toggle(draft.enhanceStyles, s, STYLES) })}
              />
              {STYLE_LABELS[s]}
            </label>
          ))}
        </fieldset>
      </Section>

      <Section
        title="Defaults for new users"
        hint="Also used when a user's choice gets turned off."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="Mode"
            value={draft.defaultMode}
            onChange={(v) => set({ defaultMode: v as Mode })}
            options={[
              { value: 'instant', label: 'Instant' },
              ...(draft.enhanceEnabled ? [{ value: 'enhanced', label: 'Enhanced' }] : []),
            ]}
          />
          <Select
            label="Style"
            value={draft.defaultStyle}
            onChange={(v) => set({ defaultStyle: v as Style })}
            options={(draft.enhanceStyles.length ? draft.enhanceStyles : [...STYLES]).map((s) => ({
              value: s,
              label: STYLE_LABELS[s],
            }))}
          />
          <Select
            label="Language"
            value={draft.defaultLanguage}
            onChange={(v) => set({ defaultLanguage: v })}
            options={languages
              .filter((l) => draft.languages.includes(l.code))
              .map((l) => ({ value: l.code, label: l.label }))}
          />
        </div>
      </Section>

      {(changes.length > 0 || savedNote) && (
        <div className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-[#111214]/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 p-4">
            {savedNote && changes.length === 0 ? (
              <p className="text-sm text-emerald-300">Saved. Users get it within 30 seconds.</p>
            ) : (
              <>
                <div className="min-w-0 flex-1 text-sm">
                  {problem ? (
                    <p className="text-amber-300">{problem}</p>
                  ) : confirming ? (
                    <ul className="list-inside list-disc text-white/80">
                      {changes.map((c) => (
                        <li key={c} className="truncate">
                          {c}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-white/60">
                      {changes.length} unsaved change{changes.length > 1 ? 's' : ''}
                    </p>
                  )}
                  {saveError && <p className="mt-1 text-red-300">{saveError}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(saved);
                    setConfirming(false);
                    setSaveError(null);
                  }}
                  className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/15"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={!!problem || saving}
                  onClick={() => (confirming ? void save() : setConfirming(true))}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40"
                >
                  {saving ? 'Saving…' : confirming ? 'Confirm and apply' : 'Review changes'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white/5 p-5">
      <h2 className="font-medium">{title}</h2>
      <p className="mb-4 text-xs text-white/50">{hint}</p>
      {children}
    </section>
  );
}

function MinutesField(props: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-white/60">{props.label}</span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          min={1}
          max={1440}
          step={1}
          value={Number.isFinite(props.value) ? props.value : ''}
          onChange={(e) => props.onChange(e.target.valueAsNumber)}
          className="w-24 rounded-lg bg-white/5 px-3 py-2 tabular-nums outline-none ring-1 ring-white/10 focus:ring-white/30"
        />
        <span className="text-white/40">min/day</span>
      </span>
    </label>
  );
}

function Select(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-white/60">{props.label}</span>
      <select
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="rounded-lg bg-white/10 px-3 py-2"
      >
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
