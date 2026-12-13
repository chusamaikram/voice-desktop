import { wrapFocusIndex } from './logic';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Mobile menu: aria-expanded toggle, focus moves in, Tab is kept inside, Esc closes. */
export function initMenu(): void {
  const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-menu]');
  if (!toggle || !menu) return;

  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  const focusables = () => [toggle, ...menu.querySelectorAll<HTMLElement>(FOCUSABLE)];

  const setOpen = (open: boolean, restoreFocus = true) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.querySelector('.sr-only')?.replaceChildren(open ? 'Close menu' : 'Menu');
    menu.hidden = !open;
    document.body.classList.toggle('menu-open', open);
    if (open) menu.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    else if (restoreFocus) toggle.focus();
  };

  toggle.addEventListener('click', () => setOpen(!isOpen()));

  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key !== 'Tab') return;
    const items = focusables();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const atEdge = e.shiftKey ? current <= 0 : current === items.length - 1 || current < 0;
    if (!atEdge) return;
    e.preventDefault();
    items[wrapFocusIndex(current, items.length, e.shiftKey)]?.focus();
  });

  // Following a link closes the menu (same-page anchors don't reload).
  menu.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) setOpen(false, false);
  });

  // Leaving the mobile breakpoint closes it.
  window.matchMedia('(min-width: 48rem)').addEventListener('change', (e) => {
    if (e.matches && isOpen()) setOpen(false, false);
  });
}
