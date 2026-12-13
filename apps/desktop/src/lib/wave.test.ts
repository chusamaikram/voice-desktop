import { describe, expect, it } from 'vitest';
import { barScale, emptyWave, pushLevel, WAVE_BARS } from './wave';

describe('waveform helpers', () => {
  it('keeps a fixed-length history, newest last', () => {
    let h = emptyWave();
    for (let i = 0; i < WAVE_BARS + 5; i++) h = pushLevel(h, 0.5);
    expect(h).toHaveLength(WAVE_BARS);
    expect(h.at(-1)).toBe(0.5);
  });

  it('rises instantly and falls gradually', () => {
    let h = pushLevel(emptyWave(), 1);
    expect(h.at(-1)).toBe(1);
    h = pushLevel(h, 0);
    expect(h.at(-1)).toBe(0.5);
  });

  it('clamps bad input', () => {
    expect(pushLevel(emptyWave(), 7).at(-1)).toBe(1);
    expect(pushLevel(emptyWave(), -1).at(-1)).toBe(0);
    expect(pushLevel(emptyWave(), Number.NaN).at(-1)).toBe(0);
  });

  it('never hides a bar and favours the centre', () => {
    expect(barScale(0, 0)).toBeCloseTo(0.1);
    const mid = Math.floor(WAVE_BARS / 2);
    expect(barScale(1, mid)).toBeGreaterThan(barScale(1, 0));
    expect(barScale(1, mid)).toBeLessThanOrEqual(1);
  });
});
