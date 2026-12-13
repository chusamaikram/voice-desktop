import { useState } from 'react';
import { formatDay } from '../lib/format';

export type ChartPoint = { day: string; value: number; detail: string };

/**
 * Single-series daily columns (magnitude over time): one hue, no legend,
 * thin bars with a rounded data end on a shared baseline, a hover tooltip
 * per bar and a table view for exact numbers.
 */
export function UsageChart({
  title,
  points,
  format,
}: {
  title: string;
  points: ChartPoint[];
  format: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...points.map((p) => p.value));
  const H = 160;
  const active = hover === null ? null : points[hover];

  return (
    <figure className="rounded-2xl bg-[var(--surface-1)] p-4">
      <figcaption className="mb-3 flex items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-white/5"
        >
          {table ? 'Chart' : 'Table'}
        </button>
      </figcaption>

      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--text-secondary)]">
              <th className="py-1 font-normal">Day (UTC)</th>
              <th className="py-1 text-right font-normal">{title}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.day} className="border-t border-white/5">
                <td className="py-1">{formatDay(p.day)}</td>
                <td className="py-1 text-right tabular-nums">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <div className="absolute right-0 top-0 text-xs text-[var(--text-secondary)] tabular-nums">
            {format(max)}
          </div>
          <div
            className="flex items-end gap-[2px] border-b border-white/15 pt-5"
            style={{ height: H }}
            onMouseLeave={() => setHover(null)}
          >
            {points.map((p, i) => (
              // Hit target is the full column slot, larger than the bar.
              <button
                key={p.day}
                type="button"
                aria-label={`${formatDay(p.day)}: ${format(p.value)}. ${p.detail}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="flex h-full flex-1 items-end justify-center outline-none"
              >
                <span
                  className="block w-full max-w-6 rounded-t-[4px] transition-opacity"
                  style={{
                    height: p.value > 0 ? `${Math.max(2, (p.value / max) * (H - 24))}px` : 0,
                    background: 'var(--series-1)',
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
              </button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-[var(--text-secondary)]">
            <span>{points[0] ? formatDay(points[0].day) : ''}</span>
            <span>{points.at(-1) ? formatDay(points.at(-1)?.day ?? '') : ''}</span>
          </div>
          {active && (
            <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-lg bg-black/90 px-3 py-2 text-xs shadow-lg">
              <p className="font-medium">{formatDay(active.day)}</p>
              <p className="tabular-nums">{format(active.value)}</p>
              <p className="text-[var(--text-secondary)]">{active.detail}</p>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
