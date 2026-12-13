import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { toastDuration, toastReducer, type Toast, type ToastKind } from '../../lib/toast';
import { cx } from './cx';
import { IconCheckCircle, IconInfo, IconX, IconXCircle } from './Icons';

type ToastApi = {
  show: (kind: ToastKind, title: string, description?: string) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, dispatch] = useReducer(toastReducer, []);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => dispatch({ type: 'dismiss', id }), []);
  const show = useCallback((kind: ToastKind, title: string, description?: string) => {
    const toast: Toast = { id: nextId.current++, kind, title };
    if (description) toast.description = description;
    dispatch({ type: 'add', toast });
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      dismiss,
      success: (t, d) => show('success', t, d),
      error: (t, d) => show('error', t, d),
      info: (t, d) => show('info', t, d),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/*
        Top-right, just under the fixed 4rem header so it never covers the
        account menu; full width on small screens. Newer toasts stack below.
        Polite region for success/info; errors use an assertive one.
      */}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-[60] flex flex-col items-stretch gap-2 p-3 sm:left-auto sm:w-[26rem] sm:items-end sm:p-4">
        <div
          aria-live="polite"
          role="status"
          className="flex w-full flex-col items-stretch gap-2 sm:items-end"
        >
          {toasts
            .filter((t) => t.kind !== 'error')
            .map((t) => (
              <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
        </div>
        <div
          aria-live="assertive"
          role="alert"
          className="flex w-full flex-col items-stretch gap-2 sm:items-end"
        >
          {toasts
            .filter((t) => t.kind === 'error')
            .map((t) => (
              <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

const ICONS = { success: IconCheckCircle, error: IconXCircle, info: IconInfo };
const TONE = { success: 'text-success', error: 'text-danger', info: 'text-info' };

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const Icon = ICONS[toast.kind];
  const paused = useRef(false);

  useEffect(() => {
    let left = toastDuration(toast.kind);
    const tick = window.setInterval(() => {
      if (paused.current) return;
      left -= 250;
      if (left <= 0) onDismiss(toast.id);
    }, 250);
    return () => window.clearInterval(tick);
  }, [toast.id, toast.kind, onDismiss]);

  return (
    <div
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
      className="pointer-events-auto flex w-full animate-toast-in items-start sm:max-w-sm gap-3 rounded-xl border border-line-strong bg-surface-3 px-4 py-3 shadow-pop"
    >
      <Icon size={18} className={cx('mt-px shrink-0', TONE[toast.kind])} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-fg">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-fg-muted">{toast.description}</p>}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
        className="-mr-1 grid size-6 shrink-0 place-items-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
      >
        <IconX size={14} />
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
