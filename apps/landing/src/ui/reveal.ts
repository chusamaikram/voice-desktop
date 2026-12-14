import { prefersReducedMotion } from './motion';

/**
 * Fade sections in as they scroll into view. Progressive enhancement: the
 * hiding class is added only here, so without JS (or with reduced motion)
 * everything is simply visible.
 */
export function initReveal(): void {
  const items = [...document.querySelectorAll<HTMLElement>('.reveal')];
  if (items.length === 0 || prefersReducedMotion() || !('IntersectionObserver' in window)) return;

  // Anything already on screen stays visible: no flash on load.
  const fold = window.innerHeight;
  const below = items.filter((el) => {
    const onScreen = el.getBoundingClientRect().top < fold;
    if (onScreen) el.classList.add('is-visible');
    return !onScreen;
  });
  document.documentElement.classList.add('js-reveal');

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  below.forEach((el) => io.observe(el));
}
