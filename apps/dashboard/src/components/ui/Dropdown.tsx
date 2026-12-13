import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cx } from './cx';

export type MenuItem =
  | {
      kind?: 'item';
      label: string;
      icon?: ReactNode;
      onSelect: () => void;
      danger?: boolean;
    }
  | { kind: 'separator' }
  | { kind: 'header'; content: ReactNode };

/**
 * Menu button: Enter/Space/ArrowDown opens, arrows move, Esc closes and
 * returns focus, a click outside closes.
 */
export function Dropdown({
  trigger,
  triggerLabel,
  items,
  align = 'end',
}: {
  trigger: ReactNode;
  triggerLabel: string;
  items: MenuItem[];
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const focusItem = (i: number) => {
    const els = menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!els || els.length === 0) return;
    els[(i + els.length) % els.length]?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="flex items-center gap-2 rounded-xl p-1 transition hover:bg-surface-2"
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={triggerLabel}
          onKeyDown={(e) => {
            const els = [
              ...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
            ];
            const i = els.indexOf(document.activeElement as HTMLElement);
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              focusItem(i + 1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              focusItem(i - 1);
            } else if (e.key === 'Home') {
              e.preventDefault();
              focusItem(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              focusItem(els.length - 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              close();
            } else if (e.key === 'Tab') {
              close(false);
            }
          }}
          className={cx(
            'absolute top-full z-50 mt-2 w-64 animate-pop-in overflow-hidden rounded-xl border border-line-strong bg-surface-3 p-1.5 shadow-pop',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item, i) => {
            if (item.kind === 'separator')
              return <div key={i} role="separator" className="my-1.5 h-px bg-line" />;
            if (item.kind === 'header')
              return (
                <div key={i} className="px-2.5 py-2">
                  {item.content}
                </div>
              );
            return (
              <button
                key={i}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  close(false);
                  item.onSelect();
                }}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition focus:outline-none focus-visible:outline-none',
                  item.danger
                    ? 'text-danger hover:bg-danger-soft focus:bg-danger-soft'
                    : 'text-fg hover:bg-surface-2 focus:bg-surface-2',
                )}
              >
                {item.icon && <span className="text-fg-muted">{item.icon}</span>}
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
