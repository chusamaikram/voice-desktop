import { useState } from 'react';
import {
  axisLabelIndexes,
  formatTick,
  linePath,
  nearestIndex,
  niceMax,
  ticks,
  tooltipAnchor,
} from '../../lib/chart';
import { ChartTooltip } from './ChartFrame';
import { useWidth } from './useWidth';

export type LinePoint = { key: string; label: string; value: number | null; lines: string[] };

const H = 180;
const PAD = 6; // room for the end dot at the edges

/**
 * Single-series trend: a 2px line (gaps where there is no value), a 10% wash
 * under it, an end dot with a surface ring, and a crosshair + tooltip on
 * hover or arrow keys.
 */
export function LineChart({
  points,
  label,
  tick = formatTick,
}: {
  points: LinePoint[];
  label: string;
  tick?: (n: number) => string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((p) => p.value);
  const max = niceMax(Math.max(0, ...values.map((v) => v ?? 0)));
  const grid = ticks(max, 4);
  const n = points.length;
  const w = Math.max(0, width - PAD * 2);
  const x = (i: number) => PAD + (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => H - (Math.min(v, max) / max) * H;
  const path = w > 0 ? linePath(values, w, H, max) : '';
  const lastIdx = values.findLastIndex((v) => v !== null);
  const last = lastIdx >= 0 ? values[lastIdx] : null;
  const active = hover === null ? null : points[hover];
  const xLabels = axisLabelIndexes(n, 3);

  // Area wash: the same path closed to the baseline, per continuous run.
  const area = path
    .split('M')
    .filter(Boolean)
    .map((run) => {
      const pts = run.split('L');
      const first = pts[0]?.split(' ')[0] ?? '0';
      const end = pts.at(-1)?.split(' ')[0] ?? '0';
      return `M${first} ${H}L${run}L${end} ${H}Z`;
    })
    .join('');

  return (
    <div className="flex gap-2">
      <div
        className="relative w-9 shrink-0 text-right text-[11px] text-fg-subtle tabular-nums"
        style={{ height: H }}
      >
        {grid.map((t) => (
          <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: y(t) }}>
            {tick(t)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div ref={ref} className="relative" style={{ height: H }}>
          {width > 0 && (
            <svg
              width={width}
              height={H}
              role="img"
              aria-label={label}
              tabIndex={0}
              className="block overflow-visible rounded-sm"
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setHover(nearestIndex(e.clientX - r.left - PAD, w, n));
              }}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(lastIdx >= 0 ? lastIdx : n - 1)}
              onBlur={() => setHover(null)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                setHover((h) => Math.min(n - 1, Math.max(0, (h ?? n - 1) + step)));
              }}
            >
              {grid.map((t) => (
                <line
                  key={t}
                  x1={0}
                  x2={width}
                  y1={y(t) + 0.5}
                  y2={y(t) + 0.5}
                  stroke={t === 0 ? 'var(--color-axis)' : 'var(--color-grid)'}
                  strokeWidth={1}
                />
              ))}
              <g transform={`translate(${PAD} 0)`}>
                <path d={area} fill="var(--color-series-1)" fillOpacity={0.1} />
                <path
                  d={path}
                  fill="none"
                  stroke="var(--color-series-1)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
              {hover !== null && (
                <line
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={0}
                  y2={H}
                  stroke="var(--color-fg-subtle)"
                  strokeWidth={1}
                />
              )}
              {last !== null && last !== undefined && hover === null && (
                <circle
                  cx={x(lastIdx)}
                  cy={y(last)}
                  r={4}
                  fill="var(--color-series-1)"
                  stroke="var(--color-surface)"
                  strokeWidth={2}
                />
              )}
              {hover !== null && active?.value !== null && active?.value !== undefined && (
                <circle
                  cx={x(hover)}
                  cy={y(active.value)}
                  r={5}
                  fill="var(--color-series-1)"
                  stroke="var(--color-surface)"
                  strokeWidth={2}
                />
              )}
            </svg>
          )}
          {active && hover !== null && width > 0 && (
            <ChartTooltip
              left={`${x(hover)}px`}
              anchor={tooltipAnchor((x(hover) / width) * 100)}
              title={active.label}
              lines={active.lines}
            />
          )}
        </div>
        <div className="relative mt-2 h-4 text-[11px] text-fg-subtle">
          {width > 0 &&
            xLabels.map((i) => {
              const a = tooltipAnchor((x(i) / width) * 100);
              return (
                <span
                  key={i}
                  className="absolute whitespace-nowrap"
                  style={{
                    left: x(i),
                    transform: `translateX(${a === 'start' ? '0' : a === 'end' ? '-100%' : '-50%'})`,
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
