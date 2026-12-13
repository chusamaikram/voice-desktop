import { nextTabIndex } from './logic';

/** Accessible tabs (automatic activation, roving tabindex, arrow keys, Home/End). */
export function initTabs(): void {
  for (const list of document.querySelectorAll<HTMLElement>('[data-tablist]')) {
    const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const panelFor = (tab: HTMLElement) =>
      document.getElementById(tab.getAttribute('aria-controls') ?? '');

    const select = (index: number, focus: boolean) => {
      tabs.forEach((tab, i) => {
        const selected = i === index;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        const panel = panelFor(tab);
        if (panel) panel.hidden = !selected;
      });
      if (focus) tabs[index]?.focus();
    };

    tabs.forEach((tab, i) => tab.addEventListener('click', () => select(i, false)));
    list.addEventListener('keydown', (e) => {
      const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (current < 0) return;
      const next = nextTabIndex(e.key, current, tabs.length);
      if (next === null) return;
      e.preventDefault();
      select(next, true);
    });
  }
}
