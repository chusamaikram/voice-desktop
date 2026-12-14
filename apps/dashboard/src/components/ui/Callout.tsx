import type { ReactNode } from 'react';
import { cx } from './cx';
import { IconAlert, IconCheckCircle, IconInfo, IconXCircle } from './Icons';

export type CalloutTone = 'info' | 'warning' | 'danger' | 'success';

const STYLE: Record<CalloutTone, string> = {
  info: 'border-info/25 bg-info-soft text-info',
  warning: 'border-warning/25 bg-warning-soft text-warning',
  danger: 'border-danger/25 bg-danger-soft text-danger',
  success: 'border-success/25 bg-success-soft text-success',
};
const ICON = { info: IconInfo, warning: IconAlert, danger: IconXCircle, success: IconCheckCircle };

/** Inline message block with an icon; the text stays in readable ink. */
export function Callout({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const Icon = ICON[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('flex gap-3 rounded-xl border px-4 py-3 text-sm', STYLE[tone], className)}
    >
      <Icon size={18} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1 text-fg">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cx(title && 'mt-0.5', 'text-fg-muted')}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
