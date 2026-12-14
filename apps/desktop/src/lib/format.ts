import type { Phase, ResultPayload } from '../types';

export const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Ready',
  connecting: 'Listening…',
  recording: 'Listening…',
  finalizing: 'Finishing…',
  enhancing: 'Polishing…',
  inserting: 'Typing…',
  success: 'Done',
  error: 'Something went wrong',
  cancelled: 'Cancelled',
};

export function isBusy(phase: Phase): boolean {
  return ['connecting', 'recording', 'finalizing', 'enhancing', 'inserting'].includes(phase);
}

export function isCapturing(phase: Phase): boolean {
  return phase === 'connecting' || phase === 'recording';
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Shows the tail of long partials so the newest words stay visible. */
export function tail(text: string, max: number): string {
  return text.length <= max ? text : `…${text.slice(text.length - max + 1).trimStart()}`;
}

export const HISTORY_LIMIT = 20;

/** Newest first, bounded. Local only: never sent anywhere. */
export function pushHistory(history: ResultPayload[], item: ResultPayload): ResultPayload[] {
  return [item, ...history].slice(0, HISTORY_LIMIT);
}
