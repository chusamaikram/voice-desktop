import { useState } from 'react';
import { percentShares, tooltipAnchor } from '../../lib/chart';
import { formatCount } from '../../lib/format';
import { ChartTooltip } from './ChartFrame';

export type SplitPart = { key: string; label: string; value: number; color: string };

/**
 * Part-to-whole as one proportional bar: segments separated by a 2px surface
 * gap, 4px rounded outer ends, a legend (two or more parts) with counts and
 * shares in text ink, and a tooltip per segment.
 */
export function SplitBar({ parts, label }: { parts: SplitPart[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((a, p) => a + p.value, 0);
  const shares = percentShares(parts.map((p) => p.value));
  let acc = 0;
  const spans = parts.map((p) => {
    const start = total > 0 ? (acc / total) * 100 : 0;
    acc += p.value;
    const width = total > 0 ? (p.value / total) * 100 : 0;
    return { start, width };
  });
  const active = hover === null ? null : parts[hover];

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-3xl font-semibold text-fg">{formatCount(total)}</p>
        <p className="text-xs text-fg-muted">users in total</p>
      </div>
      <div className="relative pt-2">
        <div
          role="group"
          aria-label={label}
          className="flex h-10 gap-[2px] overflow-hidden rounded-[4px] bg-surface-2"
          onMouseLeave={() => setHover(null)}
        >
          {parts.map((p, i) =>
            p.value > 0 ? (
              <button
                key={p.key}
                type="button"
                aria-label={`${p.label}: ${formatCount(p.value)} (${shares[i]}%)`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="h-full transition-opacity focus-visible:outline-offset-0"
                style={{
                  flexGrow: p.value,
                  flexBasis: 0,
                  minWidth: 4,
                  background: p.color,
                  opacity: hover === null || hover === i ? 1 : 0.45,
                }}
              />
            ) : null,
          )}
        </div>
        {active && hover !== null && (
          <ChartTooltip
            left={`${(spans[hover]?.start ?? 0) + (spans[hover]?.width ?? 0) / 2}%`}
            anchor={tooltipAnchor((spans[hover]?.start ?? 0) + (spans[hover]?.width ?? 0) / 2)}
            title={active.label}
            lines={[`${formatCount(active.value)} users`, `${shares[hover] ?? 0}% of total`]}
          />
        )}
      </div>
      <ul className="grid gap-2 text-sm" aria-label="Legend">
        {parts.map((p, i) => (
          <li key={p.key} className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ background: p.color }}
            />
            <span className="flex-1 text-fg">{p.label}</span>
            <span className="text-fg tabular-nums">{formatCount(p.value)}</span>
            <span className="w-11 text-right text-fg-muted tabular-nums">{shares[i]}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
