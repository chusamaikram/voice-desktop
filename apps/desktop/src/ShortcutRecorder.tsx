import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { captureShortcut, prettyShortcut } from './lib/shortcut';

/**
 * Click "Change", press the new key combination, done. The current global
 * shortcut is paused while recording so pressing it doesn't start dictation.
 */
export function ShortcutRecorder({
  value,
  onSave,
}: {
  value: string;
  onSave: (accel: string) => Promise<void>;
}) {
  const [recording, setRecording] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const recordingRef = useRef(false);

  // Never leave the global shortcut paused if this unmounts mid-recording.
  useEffect(
    () => () => {
      if (recordingRef.current) void invoke('resume_shortcut');
    },
    [],
  );

  const start = async () => {
    setError(null);
    setPreview('');
    await invoke('pause_shortcut');
    recordingRef.current = true;
    setRecording(true);
    requestAnimationFrame(() => boxRef.current?.focus());
  };

  const stop = async (resume: boolean) => {
    recordingRef.current = false;
    setRecording(false);
    setPreview('');
    if (resume) await invoke('resume_shortcut');
  };

  const onKeyDown = async (e: KeyboardEvent<HTMLDivElement>) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    const c = captureShortcut(e);
    if (c.kind === 'partial') {
      setPreview(c.display);
    } else if (c.kind === 'cancel') {
      await stop(true);
    } else if (c.kind === 'invalid') {
      setError(c.reason);
      setPreview('');
    } else {
      setPreview(prettyShortcut(c.accel));
      try {
        await onSave(c.accel); // registers the new shortcut, or restores the old one
        await stop(false);
        setError(null);
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } catch (err) {
        setError(String(err));
        setPreview('');
      }
    }
  };

  return (
    <div className="grid gap-1.5">
      <span className="text-xs text-white/50">Shortcut</span>
      <div className="flex items-center gap-2">
        <div
          ref={boxRef}
          tabIndex={recording ? 0 : -1}
          onKeyDown={(e) => void onKeyDown(e)}
          onBlur={() => recording && void stop(true)}
          className={`flex h-9 flex-1 items-center rounded-lg px-3 text-sm outline-none ${
            recording
              ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/60'
              : 'bg-black/30 text-white/85'
          }`}
        >
          {recording ? preview || 'Press the new shortcut… (Esc to cancel)' : prettyShortcut(value)}
        </div>
        {recording ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void stop(true)}
            className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
          >
            {saved ? 'Saved' : 'Change'}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
