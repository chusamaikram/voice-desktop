import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx('rounded-2xl border border-line bg-surface shadow-sm', className)}
      {...rest}
    />
  );
}

/**
 * A titled block: header (title, description, actions), body, optional footer.
 * Used for every settings card.
 */
export function Section({
  title,
  description,
  icon,
  actions,
  footer,
  children,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      aria-labelledby={headingId}
      className={cx('rounded-2xl border border-line bg-surface', className)}
    >
      <header className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
        {icon && (
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-[15px] font-semibold text-fg">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </header>
      <div className="px-5 py-5">{children}</div>
      {footer && (
        <footer className="flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-line bg-surface-2/40 px-5 py-3">
          {footer}
        </footer>
      )}
    </section>
  );
}

/** Page heading with optional description and right-side actions. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
