import { useState, type ReactNode } from 'react';
import { Skeleton } from '../ui';
import { IconChart, IconTable } from '../ui/Icons';

export type ChartTable = { columns: string[]; rows: { key: string; cells: string[] }[] };

/**
 * Card around every chart: title, subtitle, a Chart/Table toggle (the table
 * is the accessible view with exact numbers) and loading skeleton.
 */
export function ChartFrame({
  title,
  subtitle,
  table,
  loading = false,
  error,
  legend,
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  table: ChartTable;
  loading?: boolean;
  error?: string | null | undefined;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure
      className="m-0 flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5"
      aria-busy={loading}
    >
      <figcaption className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">{title}</p>
          {subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => setShowTable((t) => !t)}
          aria-pressed={showTable}
          disabled={loading || !!error}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-fg-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-40"
        >
          {showTable ? <IconChart size={14} /> : <IconTable size={14} />}
          {showTable ? 'Chart' : 'Table'}
        </button>
      </figcaption>
      {loading ? (
        <Skeleton className="h-[196px] w-full" />
      ) : error ? (
        <p className="grid h-[196px] place-items-center text-center text-sm text-fg-muted">
          {error}
        </p>
      ) : showTable ? (
        <div className="max-h-[260px] overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-surface">
              <tr className="text-left text-xs text-fg-muted">
                {table.columns.map((c, i) => (
                  <th
                    key={c}
                    scope="col"
                    className={`py-1.5 font-medium ${i > 0 ? 'text-right' : ''}`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  {r.cells.map((c, i) => (
                    <td
                      key={i}
                      className={`py-1.5 text-fg ${i > 0 ? 'text-right tabular-nums' : ''}`}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend}
          {children}
        </>
      )}
    </figure>
  );
}

/** The floating tooltip card used by every chart. Text stays in text inks. */
export function ChartTooltip({
  left,
  anchor,
  title,
  lines,
}: {
  left: string;
  anchor: 'start' | 'center' | 'end';
  title: string;
  lines: string[];
}) {
  const shift = anchor === 'start' ? '0' : anchor === 'end' ? '-100%' : '-50%';
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute top-0 z-10 min-w-28 rounded-lg border border-line-strong bg-surface-3 px-3 py-2 text-xs shadow-pop"
      style={{ left, transform: `translate(${shift}, calc(-100% - 6px))` }}
    >
      <p className="font-medium text-fg">{title}</p>
      {lines.map((l) => (
        <p key={l} className="text-fg-muted tabular-nums">
          {l}
        </p>
      ))}
    </div>
  );
}
