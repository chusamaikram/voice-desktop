import { useEffect, useState, type MouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useDictation } from './hooks/useDictation';
import { formatElapsed, isCapturing, PHASE_LABEL } from './lib/format';
import { barScale, emptyWave, pushLevel } from './lib/wave';
import { EVENTS } from './types';

/**
 * Floating, non-focusable pill. Rust shows it when dictation starts and hides
 * it a moment after the result; the close button hides it sooner.
 */
export function Indicator() {
  const { phase, message, phaseSince } = useDictation();
  const [now, setNow] = useState(() => Date.now());
  const [levels, setLevels] = useState(emptyWave);
  const capturing = isCapturing(phase);
  const thinking = phase === 'finalizing' || phase === 'enhancing' || phase === 'inserting';
  const cancellable = capturing || phase === 'finalizing' || phase === 'enhancing';

  useEffect(() => {
    if (!capturing) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [capturing]);

  // Live mic loudness from Rust, ~25 times a second.
  useEffect(() => {
    const un = listen<number>(EVENTS.level, (e) => setLevels((h) => pushLevel(h, e.payload)));
    return () => void un.then((fn) => fn());
  }, []);

  useEffect(() => {
    if (phase === 'connecting') setLevels(emptyWave());
  }, [phase]);

  const tone =
    phase === 'error'
      ? 'border-red-500/60'
      : phase === 'success'
        ? 'border-emerald-500/60'
        : 'border-white/10';

  // Drag the pill anywhere; Rust remembers where it was dropped.
  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    void getCurrentWindow().startDragging();
  };

  const label =
    phase === 'error' || phase === 'success' || phase === 'idle'
      ? (message ?? PHASE_LABEL[phase])
      : PHASE_LABEL[phase];

  return (
    <div className="flex h-screen items-center justify-center p-1">
      <div
        onMouseDown={onMouseDown}
        title="Drag to move"
        className={`flex h-full w-full cursor-grab items-center gap-2 rounded-full border ${tone} bg-[#14161d]/95 px-3 shadow-lg active:cursor-grabbing`}
      >
        <Dot phase={phase} />
        {capturing || thinking ? (
          <>
            <Wave levels={levels} thinking={thinking} />
            <span className="w-12 shrink-0 text-right text-[10px] tabular-nums text-white/50">
              {capturing ? formatElapsed(now - phaseSince) : label}
            </span>
          </>
        ) : (
          <p className="min-w-0 flex-1 truncate text-xs text-white/90">{label}</p>
        )}
        {cancellable ? (
          <button
            type="button"
            title="Cancel dictation"
            aria-label="Cancel dictation"
            onClick={() => void invoke('cancel_dictation')}
            className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-xs text-white/60 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        ) : (
          phase !== 'inserting' && (
            <button
              type="button"
              title="Hide (comes back when you press the shortcut)"
              aria-label="Hide"
              onClick={() => void invoke('dismiss_indicator')}
              className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-full text-[10px] text-white/40 hover:bg-white/10 hover:text-white"
            >
              ✕
            </button>
          )
        )}
      </div>
    </div>
  );
}

/**
 * Mirrored bar waveform. Live: bars scroll left with your voice level.
 * Thinking: a soft ripple while the transcript is finalised or polished.
 */
function Wave({ levels, thinking }: { levels: number[]; thinking: boolean }) {
  return (
    <div className="flex h-6 min-w-0 flex-1 items-center justify-between gap-[2px]" aria-hidden>
      {levels.map((level, i) => (
        <span
          // Fixed positions: the history shifts through them.
          key={i}
          className={`wave-bar h-full w-[3px] rounded-full ${
            thinking ? 'wave-bar-thinking bg-indigo-300/70' : 'bg-white/85'
          }`}
          style={
            thinking
              ? { animationDelay: `${i * 45}ms` }
              : { transform: `scaleY(${barScale(level, i, levels.length)})` }
          }
        />
      ))}
    </div>
  );
}

function Dot({ phase }: { phase: string }) {
  if (phase === 'recording' || phase === 'connecting') {
    return (
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
      </span>
    );
  }
  const color =
    phase === 'error' ? 'bg-red-500' : phase === 'success' ? 'bg-emerald-500' : 'bg-indigo-400';
  const pulse = phase === 'finalizing' || phase === 'enhancing' || phase === 'inserting';
  return (
    <span
      className={`h-2.5 w-2.5 shrink-0 rounded-full ${color} ${pulse ? 'animate-pulse' : ''}`}
    />
  );
}
