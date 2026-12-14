import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pages, readSiteConfig } from '../../site.config';
import { renderPage } from './html';

const root = resolve(import.meta.dirname, '../..');
const { tokens } = readSiteConfig({});
const render = (file: string) =>
  renderPage(
    readFileSync(resolve(root, file), 'utf8'),
    (p) => readFileSync(resolve(root, p), 'utf8'),
    tokens,
    file,
  );
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const rendered = pages.map((p) => ({ ...p, html: render(p.file) }));

describe('every page', () => {
  it.each(rendered)('$file renders with exactly one h1, lang and a description', ({ html }) => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('<html lang="en">');
    expect(html).toMatch(/<meta name="description" content="[^"]{50,170}"/);
  });

  it('has a unique title', () => {
    const titles = rendered.map((p) => /<title>([^<]+)<\/title>/.exec(p.html)?.[1]);
    expect(new Set(titles).size).toBe(rendered.length);
  });

  it.each(rendered.filter((p) => p.inSitemap))('$file has its own canonical URL', (p) => {
    expect(p.html).toContain(`<link rel="canonical" href="${tokens.SITE_URL}${p.path}" />`);
  });

  it.each(rendered)('$file has only valid JSON-LD and no inline executable script', ({ html }) => {
    for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      const [, attrs = '', body = ''] = m;
      if (attrs.includes('application/ld+json')) expect(() => JSON.parse(body)).not.toThrow();
      else expect(body.trim()).toBe(''); // module scripts are external (CSP: script-src 'self')
    }
    expect(html).not.toMatch(/\son[a-z]+="/); // no inline event handlers
  });

  it.each(rendered)('$file never claims things Voice does not do', ({ html }) => {
    const visible = text(html).toLowerCase();
    expect(visible).not.toMatch(/works offline|offline mode|for mac|macos app|testimonial|★/);
  });
});

describe('home page FAQ', () => {
  const home = rendered.find((p) => p.path === '/')?.html ?? '';

  it('matches the FAQPage JSON-LD exactly', () => {
    const visible = [
      ...home.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p class="answer">([\s\S]*?)<\/p>/g),
    ].map(([, q = '', a = '']) => ({ q: text(q), a: text(a) }));

    const ld = [...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(([, body = '']) => JSON.parse(body) as { '@type'?: string; mainEntity?: unknown[] })
      .find((j) => j['@type'] === 'FAQPage');
    const structured = (
      (ld?.mainEntity ?? []) as { name: string; acceptedAnswer: { text: string } }[]
    ).map((e) => ({ q: e.name, a: e.acceptedAnswer.text }));

    expect(visible.length).toBeGreaterThanOrEqual(8);
    expect(structured).toEqual(visible);
  });
});
