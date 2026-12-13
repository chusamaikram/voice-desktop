/** Pure helpers for the hand-built charts. */

/** A round axis maximum at or above `v`: 1, 2, 2.5, 5 x 10^k. Never below 1. */
export function niceMax(v: number): number {
  if (!Number.isFinite(v) || v <= 1) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * exp >= v) return m * exp;
  }
  return 10 * exp;
}

/** Evenly spaced ticks from 0 to `max` inclusive. */
export function ticks(max: number, count = 4): number[] {
  const step = max / count;
  return Array.from({ length: count + 1 }, (_, i) => Number((i * step).toFixed(6)));
}

/** Axis tick text: full under 10,000, compact (10K, 1.5M) at or above. */
export function formatTick(n: number): string {
  if (Math.abs(n) < 10_000) return n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (Math.abs(n) < 1_000_000) return `${Number((n / 1000).toFixed(1))}K`;
  return `${Number((n / 1_000_000).toFixed(1))}M`;
}

/**
 * How to anchor a tooltip at `pct` (0–100) across the plot so it never spills
 * out of the chart: from the left edge, centered, or from the right edge.
 */
export function tooltipAnchor(pct: number): 'start' | 'center' | 'end' {
  if (pct < 18) return 'start';
  if (pct > 82) return 'end';
  return 'center';
}

/** Errors as a share of dictations, or null for a day with none. */
export const errorRate = (errors: number, sessions: number): number | null =>
  sessions > 0 ? errors / sessions : null;

/**
 * SVG path through `values` spread across `width`, scaled to `max` over
 * `height` (y grows down). Null values break the line into separate runs.
 */
export function linePath(
  values: (number | null)[],
  width: number,
  height: number,
  max: number,
): string {
  const n = values.length;
  if (n === 0 || max <= 0) return '';
  const x = (i: number) => (n === 1 ? width / 2 : (i / (n - 1)) * width);
  const y = (v: number) => height - (Math.min(v, max) / max) * height;
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${round(x(i))} ${round(y(v))}`;
    pen = true;
  });
  return d;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Index of the point nearest to `px` along a width with `n` evenly spaced points. */
export function nearestIndex(px: number, width: number, n: number): number {
  if (n <= 1 || width <= 0) return 0;
  const i = Math.round((px / width) * (n - 1));
  return Math.min(n - 1, Math.max(0, i));
}

/** Shares of a whole as percentages that add up to exactly 100 (largest remainder). */
export function percentShares(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left--;
  }
  return floors;
}

/** Labels for a few evenly spread x positions (first, middle, last). */
export function axisLabelIndexes(n: number, wanted = 3): number[] {
  if (n <= 0) return [];
  if (n <= wanted) return Array.from({ length: n }, (_, i) => i);
  const out = new Set<number>();
  for (let k = 0; k < wanted; k++) out.add(Math.round((k / (wanted - 1)) * (n - 1)));
  return [...out];
}
