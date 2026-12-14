import { useState } from 'react';
import { axisLabelIndexes, formatTick, niceMax, ticks, tooltipAnchor } from '../../lib/chart';
import { ChartTooltip } from './ChartFrame';

export type ColumnPoint = { key: string; label: string; value: number; lines: string[] };

const H = 180;

/**
 * Single-series columns over time: one hue, no legend, bars at most 24px
 * wide with a 4px rounded top on a shared baseline, 2px gaps, hairline grid,
 * a hover/focus tooltip per bar.
 */
export function ColumnChart({
  points,
  label,
  tick = formatTick,
}: {
  points: ColumnPoint[];
  /** Accessible name for the plot, e.g. "Dictation minutes per day". */
  label: string;
  tick?: (n: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const grid = ticks(max, 4);
  const active = hover === null ? null : points[hover];
  const n = points.length;
  const xLabels = axisLabelIndexes(n, 3);

  return (
    <div className="flex gap-2">
      {/* Y axis ticks */}
      <div
        className="relative w-9 shrink-0 text-right text-[11px] text-fg-subtle tabular-nums"
        style={{ height: H }}
      >
        {grid.map((t) => (
          <span
            key={t}
            className="absolute right-0 -translate-y-1/2"
            style={{ top: H - (t / max) * H }}
          >
            {tick(t)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height: H }}>
          {grid.map((t) => (
            <div
              key={t}
              aria-hidden="true"
              className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-axis' : 'bg-grid'}`}
              style={{ top: H - (t / max) * H }}
            />
          ))}
          <div
            role="group"
            aria-label={label}
            className="absolute inset-0 flex items-end gap-[2px]"
            onMouseLeave={() => setHover(null)}
            onKeyDown={(e) => {
              // One tab stop; arrows walk the bars.
              const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const btns = e.currentTarget.querySelectorAll<HTMLButtonElement>('button');
              const next = Math.min(n - 1, Math.max(0, (hover ?? n - 1) + step));
              btns[next]?.focus();
            }}
          >
            {points.map((p, i) => (
              // The whole column slot is the hit target, larger than the bar.
              <button
                key={p.key}
                type="button"
                tabIndex={i === (hover ?? n - 1) ? 0 : -1}
                aria-label={`${p.label}: ${p.lines.join(', ')}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="flex h-full min-w-0 flex-1 items-end justify-center rounded-sm focus-visible:outline-offset-0"
              >
                <span
                  className="block w-full max-w-6 rounded-t-[4px] bg-series-1 transition-opacity"
                  style={{
                    height: p.value > 0 ? Math.max(2, (p.value / max) * H) : 0,
                    opacity: hover === null || hover === i ? 1 : 0.4,
                  }}
                />
              </button>
            ))}
          </div>
          {active && hover !== null && (
            <ChartTooltip
              left={`${((hover + 0.5) / n) * 100}%`}
              anchor={tooltipAnchor(((hover + 0.5) / n) * 100)}
              title={active.label}
              lines={active.lines}
            />
          )}
        </div>
        <div className="relative mt-2 h-4 text-[11px] text-fg-subtle">
          {xLabels.map((i) => {
            const pct = ((i + 0.5) / n) * 100;
            const a = tooltipAnchor(pct);
            return (
              <span
                key={i}
                className="absolute whitespace-nowrap"
                style={{
                  left: `${pct}%`,
                  transform: `translateX(${a === 'start' ? '-10%' : a === 'end' ? '-90%' : '-50%'})`,
                }}
              >
                {points[i]?.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
