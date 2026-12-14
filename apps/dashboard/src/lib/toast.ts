/** Toast queue state, kept pure so it can be tested without a DOM. */

export type ToastKind = 'success' | 'error' | 'info';
export type Toast = { id: number; kind: ToastKind; title: string; description?: string };
export type ToastAction =
  { type: 'add'; toast: Toast } | { type: 'dismiss'; id: number } | { type: 'clear' };

/** At most this many on screen; the oldest goes first. */
export const MAX_TOASTS = 4;

/** How long a toast stays, in ms. Errors linger so they can be read. */
export const toastDuration = (kind: ToastKind) => (kind === 'error' ? 8000 : 4500);

export function toastReducer(state: Toast[], action: ToastAction): Toast[] {
  switch (action.type) {
    case 'add': {
      // The same message twice in a row just refreshes the existing toast.
      const rest = state.filter(
        (t) => !(t.title === action.toast.title && t.kind === action.toast.kind),
      );
      return [...rest, action.toast].slice(-MAX_TOASTS);
    }
    case 'dismiss':
      return state.filter((t) => t.id !== action.id);
    case 'clear':
      return [];
  }
}
