import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { EVENTS, type Phase, type PhasePayload, type ResultPayload, type Snapshot } from '../types';

/** Subscribes to dictation events from the Rust side. */
export function useDictation() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [partial, setPartial] = useState('');
  const [phaseSince, setPhaseSince] = useState(() => Date.now());
  const [lastResult, setLastResult] = useState<ResultPayload | null>(null);
  const [resultSeq, setResultSeq] = useState(0);

  useEffect(() => {
    let alive = true;
    void invoke<Snapshot>('get_snapshot').then((s) => {
      if (!alive) return;
      setSnapshot(s);
      setPhase(s.phase);
      setLastResult(s.lastResult);
    });

    const unlisteners = [
      listen<PhasePayload>(EVENTS.phase, (e) => {
        setPhase(e.payload.phase);
        setMessage(e.payload.message);
        if (e.payload.phase === 'connecting') {
          setPartial('');
          setPhaseSince(Date.now());
        }
      }),
      listen<string>(EVENTS.partial, (e) => setPartial(e.payload)),
      listen<ResultPayload>(EVENTS.result, (e) => {
        setLastResult(e.payload);
        setResultSeq((n) => n + 1);
      }),
    ];
    return () => {
      alive = false;
      for (const u of unlisteners) void u.then((fn) => fn());
    };
  }, []);

  return { snapshot, setSnapshot, phase, message, partial, phaseSince, lastResult, resultSeq };
}
