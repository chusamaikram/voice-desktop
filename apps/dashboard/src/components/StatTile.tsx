import type { ReactNode } from 'react';
import { Skeleton } from './ui';

/** Headline number: a hero value with a label, no chart needed. */
export function StatTile({
  label,
  value,
  hint,
  icon,
  loading = false,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  icon?: ReactNode;
  loading?: boolean;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4"
      aria-busy={loading}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-fg-muted">{label}</p>
        {icon && <span className="text-fg-subtle">{icon}</span>}
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-2 h-7 w-20" />
          <Skeleton className="mt-2 h-3 w-24" />
        </>
      ) : (
        <>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-fg">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>}
        </>
      )}
    </div>
  );
}
