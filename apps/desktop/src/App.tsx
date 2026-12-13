import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Account } from './Account';
import { useAuth } from './hooks/useAuth';
import { useDictation } from './hooks/useDictation';
import { useRemote } from './hooks/useRemote';
import type { Me } from './lib/auth';
import { isBusy, isCapturing, PHASE_LABEL, pushHistory } from './lib/format';
import { offeredStyles, resolvePrefs, samePrefs, type Prefs, type RemoteConfig } from './lib/prefs';
import { prettyShortcut } from './lib/shortcut';
import { getSupabase } from './lib/supabase';
import { ShortcutRecorder } from './ShortcutRecorder';
import { SignIn } from './SignIn';
import type { ResultPayload, Settings, Style } from './types';

const STYLE_LABELS: Record<Style, string> = {
  natural: 'Natural',
  professional: 'Professional',
  casual: 'Casual',
  email: 'Email',
};

export function App() {
  const { snapshot, setSnapshot, phase, message, partial, lastResult, resultSeq } = useDictation();
  const [history, setHistory] = useState<ResultPayload[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const auth = useAuth();
  const supabase = getSupabase();
  const token = auth.status === 'signed_in' ? auth.session.access_token : null;
  const serverUrl = snapshot?.serverUrl ?? '';
  const me = useRemote<Me>(serverUrl, '/v1/me', token, resultSeq);
  const remote = useRemote<RemoteConfig>(serverUrl, '/v1/config', token, resultSeq);
  const config = remote.data;

  useEffect(() => {
    if (resultSeq > 0 && lastResult) setHistory((h) => pushHistory(h, lastResult));
  }, [resultSeq, lastResult]);

  // Keep saved preferences inside what the admin allows (and apply the
  // admin's defaults on first run).
  const settings = snapshot?.settings;
  useEffect(() => {
    if (!settings || !config) return;
    const { prefs, notes: changed } = resolvePrefs(settings, config);
    if (changed.length) setNotes(changed);
    if (samePrefs(prefs, settings)) return;
    void invoke<Settings>('save_settings', { settings: { ...settings, ...prefs } }).then((saved) =>
      setSnapshot((s) => (s ? { ...s, settings: saved } : s)),
    );
  }, [settings, config, setSnapshot]);

  if (!snapshot || !settings || auth.status === 'loading') {
    return <div className="p-6 text-white/50">Loading…</div>;
  }
  if (auth.status === 'signed_out' && supabase) return <SignIn supabase={supabase} />;

  const save = async (next: Settings) => {
    const saved = await invoke<Settings>('save_settings', { settings: next });
    setSnapshot({ ...snapshot, settings: saved });
  };
  const choose = (p: Partial<Prefs>) => {
    setNotes([]);
    void save({ ...settings, ...p, customized: true });
  };

  const capturing = isCapturing(phase);
  const enhanceAllowed = config ? config.enhance.enabled : true;
  const styles = offeredStyles(config);
  const languages = config?.languages ?? [{ code: settings.language, label: settings.language }];

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Voice</h1>
        <StatusPill phase={phase} />
      </header>

      {auth.status === 'disabled' && !snapshot.tokenConfigured && (
        <Banner tone="warn">
          Sign-in isn&apos;t set up in this build. Please install the official Voice app.
        </Banner>
      )}
      {auth.status === 'signed_in' && supabase && (
        <Account
          supabase={supabase}
          session={auth.session}
          me={me.data}
          failed={me.failed}
          onRetry={() => {
            me.reload();
            remote.reload();
          }}
        />
      )}
      {phase === 'error' && message && <Banner tone="error">{message}</Banner>}
      {notes.map((n) => (
        <Banner key={n} tone="warn">
          {n}
        </Banner>
      ))}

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
        <h2 className="text-sm font-medium text-white/70">Preferences</h2>
        {enhanceAllowed && (
          <Label text="Mode">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 p-1">
              {(['instant', 'enhanced'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={settings.mode === m}
                  onClick={() => choose({ mode: m })}
                  className={`rounded-md py-1.5 text-sm capitalize ${
                    settings.mode === m ? 'bg-indigo-600 text-white' : 'text-white/60'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </Label>
        )}
        {enhanceAllowed && settings.mode === 'enhanced' && styles.length > 0 && (
          <Label text="Style">
            <select
              value={settings.style}
              onChange={(e) => choose({ style: e.target.value as Style })}
              className="w-full rounded-lg bg-black/30 px-3 py-2 text-sm"
            >
              {styles.map((s) => (
                <option key={s} value={s}>
                  {STYLE_LABELS[s]}
                </option>
              ))}
            </select>
          </Label>
        )}
        <Label text="Language">
          <select
            value={settings.language}
            disabled={!config}
            onChange={(e) => choose({ language: e.target.value })}
            className="w-full rounded-lg bg-black/30 px-3 py-2 text-sm disabled:opacity-60"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </Label>
        <ShortcutRecorder
          value={settings.shortcut}
          onSave={(accel) => save({ ...settings, shortcut: accel })}
        />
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
