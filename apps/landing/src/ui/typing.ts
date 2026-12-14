import { formatElapsed, splitWords, wordDelay } from './logic';
import { prefersReducedMotion } from './motion';

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * Hero illustration: the pill listens while the email body is typed word by
 * word, then the pill hides itself, like the real app. Without JS, or with
 * reduced motion, the finished email and a static pill are shown instead.
 * The loop pauses while the hero is off screen or the tab is hidden.
 */
export function initTyping(): void {
  const body = document.querySelector<HTMLElement>('[data-typed]');
  const pill = document.querySelector<HTMLElement>('.hero-pill [data-pill]');
  if (!body || !pill || prefersReducedMotion()) return;

  const time = pill.querySelector<HTMLElement>('[data-pill-time]');
  const words = splitWords(body.textContent ?? '');
  if (words.length === 0) return;

  const spans = words.map((word) => {
    const span = document.createElement('span');
    span.className = 'w is-pending';
    span.textContent = word;
    return span;
  });
  const caret = document.createElement('span');
  caret.className = 'caret';
  body.replaceChildren();
  spans.forEach((span, i) => {
    if (i > 0) body.append(' ');
    body.append(span);
  });

  let onScreen = true;
  const active = () => onScreen && document.visibilityState === 'visible';
  const whenActive = async () => {
    while (!active()) await sleep(200);
  };
  new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    pill.classList.toggle('is-paused', !onScreen);
  }).observe(body);

  const run = async () => {
    for (;;) {
      spans.forEach((s) => s.classList.add('is-pending'));
      body.prepend(caret);
      if (time) time.textContent = '0:00';
      pill.classList.remove('is-hidden', 'is-paused');
      await sleep(900);

      let elapsed = 0;
      for (const [i, span] of spans.entries()) {
        await whenActive();
        const delay = wordDelay(words[i] ?? '');
        await sleep(delay);
        elapsed += delay;
        span.classList.remove('is-pending');
        span.after(caret);
        if (time) time.textContent = formatElapsed(elapsed + 900);
      }

      await sleep(700);
      pill.classList.add('is-hidden', 'is-paused');
      await sleep(3600);
      await whenActive();
      spans.forEach((s) => s.classList.add('is-pending'));
      await sleep(450);
    }
  };
  void run();
}
