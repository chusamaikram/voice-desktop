/**
 * Download buttons show a short loading state when clicked. The link itself
 * navigates as normal; this is feedback only.
 */
export function initDownloadButtons(): void {
  const buttons = document.querySelectorAll<HTMLAnchorElement>('a[data-download]');
  for (const button of buttons) {
    button.addEventListener('click', (e) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      button.classList.add('is-loading');
      button.setAttribute('aria-busy', 'true');
      // A direct installer download doesn't leave the page: reset after a moment.
      window.setTimeout(() => reset(button), 2500);
    });
  }
  // Coming back with the browser's Back button restores the page from cache.
  window.addEventListener('pageshow', () => buttons.forEach(reset));
}

function reset(button: HTMLAnchorElement): void {
  button.classList.remove('is-loading');
  button.removeAttribute('aria-busy');
}
