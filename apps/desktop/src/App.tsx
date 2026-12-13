import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Account } from './Account';
import { useAuth } from './hooks/useAuth';
import { useDictation } from './hooks/useDictation';
import { isBusy, isCapturing, PHASE_LABEL, pushHistory } from './lib/format';
import { prettyShortcut } from './lib/shortcut';
import { getSupabase } from './lib/supabase';
import { ShortcutRecorder } from './ShortcutRecorder';
import { SignIn } from './SignIn';
import { STYLES, type ResultPayload, type Settings, type Style } from './types';

export function App() {
  const { snapshot, setSnapshot, phase, message, partial, lastResult, resultSeq } = useDictation();
  const [history, setHistory] = useState<ResultPayload[]>([]);
  const auth = useAuth();
  const supabase = getSupabase();

  useEffect(() => {
    if (resultSeq > 0 && lastResult) setHistory((h) => pushHistory(h, lastResult));
  }, [resultSeq, lastResult]);

  if (!snapshot || auth.status === 'loading') {
    return <div className="p-6 text-white/50">Loading…</div>;
  }
  if (auth.status === 'signed_out' && supabase) return <SignIn supabase={supabase} />;
  const settings = snapshot.settings;

  const save = async (next: Settings) => {
    const saved = await invoke<Settings>('save_settings', { settings: next });
    setSnapshot({ ...snapshot, settings: saved });
  };

  const capturing = isCapturing(phase);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Voice</h1>
        <StatusPill phase={phase} />
      </header>

      {auth.status === 'disabled' && !snapshot.tokenConfigured && (
        <Banner tone="warn">
          Sign-in isn't configured. Set <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>, or <code>VOICE_API_TOKEN</code> for local
          development.
        </Banner>
      )}
      {auth.status === 'signed_in' && supabase && (
        <Account
          supabase={supabase}
          session={auth.session}
          serverUrl={settings.serverUrl}
          refreshKey={resultSeq}
        />
      )}
      {phase === 'error' && message && <Banner tone="error">{message}</Banner>}

      <section className="flex flex-col items-center gap-3 rounded-2xl bg-white/[0.03] p-5">
        <button
          type="button"
          onClick={() => void invoke('toggle_dictation')}
          disabled={isBusy(phase) && !capturing}
          className={`grid h-20 w-20 place-items-center rounded-full text-3xl transition ${
            capturing
              ? 'bg-red-500 shadow-[0_0_0_8px_rgba(239,68,68,0.2)]'
              : 'bg-indigo-600 hover:bg-indigo-500'
          } disabled:opacity-50`}
          title={capturing ? 'Stop' : 'Start dictation'}
        >
          {capturing ? '■' : '🎙'}
        </button>
        <p className="text-center text-sm text-white/60">
          Press <Kbd>{prettyShortcut(settings.shortcut)}</Kbd> anywhere. Tap to toggle, or hold to
          talk.
        </p>
        {capturing && partial && (
          <p className="selectable w-full rounded-lg bg-black/30 p-3 text-sm text-white/80">
            {partial}
          </p>
        )}
      </section>

      <section className="grid gap-3 rounded-2xl bg-white/[0.03] p-4">
        <Label text="Mode">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 p-1">
            {(['instant', 'enhanced'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void save({ ...settings, mode: m })}
                className={`rounded-md py-1.5 text-sm capitalize ${
                  settings.mode === m ? 'bg-indigo-600 text-white' : 'text-white/60'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </Label>
        {settings.mode === 'enhanced' && (
          <Label text="Style">
            <select
              value={settings.style}
              onChange={(e) => void save({ ...settings, style: e.target.value as Style })}
              className="w-full rounded-lg bg-black/30 px-3 py-2 text-sm capitalize"
            >
              {STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Label>
        )}
        <ShortcutRecorder
          value={settings.shortcut}
          onSave={(accel) => save({ ...settings, shortcut: accel })}
        />
        <SettingsForm settings={settings} onSave={save} />
      </section>

      {lastResult && !lastResult.inserted && phase === 'error' && (
        <Banner tone="error">
          Couldn&apos;t type it into your app. Your text is safe below — use Copy.
        </Banner>
      )}

      <section className="grid gap-2">
        <h2 className="text-sm font-medium text-white/70">Recent (this device only)</h2>
        {history.length === 0 && lastResult && <HistoryItem item={lastResult} />}
        {history.map((h, i) => (
          <HistoryItem key={`${resultSeq}-${i}`} item={h} />
        ))}
        {history.length === 0 && !lastResult && (
          <p className="text-sm text-white/40">Your dictations will appear here.</p>
        )}
      </section>
    </div>
  );
}

function SettingsForm({
  settings,
  onSave,
}: {
  settings: Settings;
  onSave: (s: Settings) => Promise<void>;
}) {
  const [draft, setDraft] = useState(settings);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty = draft.language !== settings.language || draft.serverUrl !== settings.serverUrl;

  const submit = async () => {
    setError(null);
    try {
      await onSave({ ...settings, ...pick(draft) });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-[90px_1fr] gap-3">
        <Label text="Language">
          <input
            value={draft.language}
            onChange={(e) => setDraft({ ...draft, language: e.target.value })}
            className="w-full rounded-lg bg-black/30 px-3 py-2 text-sm"
            placeholder="en"
          />
        </Label>
        <Label text="Server">
          <input
            value={draft.serverUrl}
            onChange={(e) => setDraft({ ...draft, serverUrl: e.target.value })}
            className="w-full rounded-lg bg-black/30 px-3 py-2 text-sm"
          />
        </Label>
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <button
        type="button"
        disabled={!dirty}
        onClick={() => void submit()}
        className="rounded-lg bg-white/10 py-2 text-sm hover:bg-white/15 disabled:opacity-40"
      >
        {saved ? 'Saved' : 'Save settings'}
      </button>
    </div>
  );
}

function pick(s: Settings) {
  return {
    language: s.language.trim(),
    serverUrl: s.serverUrl.trim(),
  };
}

function HistoryItem({ item }: { item: ResultPayload }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(item.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div className="rounded-xl bg-white/[0.03] p-3">
      <p className="selectable whitespace-pre-wrap text-sm text-white/85">{item.text}</p>
      <div className="mt-2 flex items-center justify-between text-[11px] text-white/40">
        <span>
          {item.enhanced ? 'Enhanced' : 'As spoken'}
          {item.warning ? ` · ${item.warning}` : ''}
          {!item.inserted ? ' · not typed' : ''}
        </span>
        <button type="button" onClick={() => void copy()} className="hover:text-white">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

function StatusPill({ phase }: { phase: keyof typeof PHASE_LABEL }) {
  const color = isCapturing(phase)
    ? 'bg-red-500/20 text-red-300'
    : phase === 'error'
      ? 'bg-red-500/20 text-red-300'
      : isBusy(phase)
        ? 'bg-indigo-500/20 text-indigo-300'
        : 'bg-white/10 text-white/60';
  return <span className={`rounded-full px-2.5 py-1 text-xs ${color}`}>{PHASE_LABEL[phase]}</span>;
}

function Banner({ tone, children }: { tone: 'warn' | 'error'; children: React.ReactNode }) {
  const cls =
    tone === 'warn'
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
      : 'border-red-500/40 bg-red-500/10 text-red-200';
  return <div className={`rounded-xl border p-3 text-sm ${cls}`}>{children}</div>;
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs text-white/50">{text}</span>
      {children}
    </label>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-sans text-xs text-white/80">
      {children}
    </kbd>
  );
}
