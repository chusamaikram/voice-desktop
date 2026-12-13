/** Number of bars in the pill waveform (~0.9 s of history at 25 levels/s). */
export const WAVE_BARS = 22;

export const emptyWave = (): number[] => Array.from({ length: WAVE_BARS }, () => 0);

/**
 * Appends a 0..1 mic level to the scrolling history, newest on the right.
 * Fast attack, slower release, so speech looks lively but not jittery.
 */
export function pushLevel(history: number[], level: number): number[] {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  const last = history.at(-1) ?? 0;
  const smoothed = clamped >= last ? clamped : last * 0.5 + clamped * 0.5;
  return [...history.slice(-(WAVE_BARS - 1)), smoothed];
}

/**
 * Bar height as a fraction of the track. Bars near the centre are a bit taller
 * so the wave reads as a voice shape, and never fully disappear.
 */
export function barScale(level: number, index: number, count = WAVE_BARS): number {
  const centre = (count - 1) / 2;
  const emphasis = 1 - (Math.abs(index - centre) / centre) * 0.35;
  return Math.min(1, 0.1 + level * 0.9 * emphasis);
}
