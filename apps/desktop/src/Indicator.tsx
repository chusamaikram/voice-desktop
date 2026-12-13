import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useDictation } from './hooks/useDictation';
import { formatElapsed, isCapturing, PHASE_LABEL } from './lib/format';
import { barScale, emptyWave, pushLevel } from './lib/wave';
import { EVENTS } from './types';

/** Floating, non-focusable pill shown while dictating. */
export function Indicator() {
  const { phase, message, phaseSince } = useDictation();
  const [now, setNow] = useState(() => Date.now());
  const [levels, setLevels] = useState(emptyWave);
  const capturing = isCapturing(phase);
  const thinking = phase === 'finalizing' || phase === 'enhancing' || phase === 'inserting';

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

  const label =
    phase === 'error' || phase === 'success' || phase === 'idle'
      ? (message ?? PHASE_LABEL[phase])
      : PHASE_LABEL[phase];

  return (
    <div className="flex h-screen items-center justify-center p-1">
      <div
        className={`flex h-full w-full items-center gap-3 rounded-full border ${tone} bg-[#14161d]/95 px-4 shadow-xl`}
      >
        <Dot phase={phase} />
        {capturing || thinking ? (
          <>
            <Wave levels={levels} thinking={thinking} />
            <span className="w-16 shrink-0 text-right text-[11px] tabular-nums text-white/50">
              {capturing ? formatElapsed(now - phaseSince) : label}
            </span>
          </>
        ) : (
          <p className="min-w-0 flex-1 truncate text-sm text-white/90">{label}</p>
        )}
        {(capturing || phase === 'finalizing' || phase === 'enhancing') && (
          <button
            type="button"
            title="Cancel"
            onClick={() => void invoke('cancel_dictation')}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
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
    <div className="flex h-8 min-w-0 flex-1 items-center justify-between gap-[3px]" aria-hidden>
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
      <span className="relative flex h-3 w-3 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
      </span>
    );
  }
  const color =
    phase === 'error' ? 'bg-red-500' : phase === 'success' ? 'bg-emerald-500' : 'bg-indigo-400';
  const pulse = phase === 'finalizing' || phase === 'enhancing' || phase === 'inserting';
  return (
    <span className={`h-3 w-3 shrink-0 rounded-full ${color} ${pulse ? 'animate-pulse' : ''}`} />
  );
}
