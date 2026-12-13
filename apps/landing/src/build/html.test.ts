import { describe, expect, it } from 'vitest';
import {
  fillTokens,
  parseParams,
  renderConditionals,
  renderIncludes,
  renderPage,
  renderSitemap,
  renderText,
} from './html';

const partials: Record<string, string> = {
  'partials/head.html':
    '<title>{{title}}</title><link rel="canonical" href="{{SITE_URL}}{{path}}">',
  'partials/outer.html': '<header><!-- @include partials/inner.html label="Hi" --></header>',
  'partials/inner.html': '<b>{{label}}</b>',
  'partials/loop.html': '<!-- @include partials/loop.html -->',
};
const read = (p: string) => {
  const body = partials[p];
  if (body === undefined) throw new Error(`missing ${p}`);
  return body;
};
const tokens = { SITE_URL: 'https://example.test', YEAR: '2026', DOWNLOAD_URL: '' };

describe('parseParams', () => {
  it('reads key="value" pairs', () => {
    expect(parseParams(' title="A — b" path="/x/"')).toEqual({ title: 'A — b', path: '/x/' });
  });
  it('returns an empty object for no params', () => {
    expect(parseParams('')).toEqual({});
  });
});

describe('fillTokens', () => {
  it('replaces known tokens and leaves unknown ones', () => {
    expect(fillTokens('{{A}} {{ B }} {{C}}', { A: '1', B: '2' })).toBe('1 2 {{C}}');
  });
  it('replaces with empty strings', () => {
    expect(fillTokens('[{{A}}]', { A: '' })).toBe('[]');
  });
  it('ignores inherited object keys', () => {
    expect(fillTokens('{{toString}}', {})).toBe('{{toString}}');
  });
});

describe('renderIncludes', () => {
  it('inlines a partial with params', () => {
    const out = renderIncludes('<!-- @include partials/head.html title="Home" path="/" -->', read);
    expect(out).toBe('<title>Home</title><link rel="canonical" href="{{SITE_URL}}/">');
  });
  it('supports nested includes', () => {
    expect(renderIncludes('<!--@include partials/outer.html-->', read)).toBe(
      '<header><b>Hi</b></header>',
    );
  });
  it('rejects paths outside partials/', () => {
    expect(() => renderIncludes('<!-- @include ../secret.html -->', read)).toThrow(/partials/);
    expect(() => renderIncludes('<!-- @include partials/../x.html -->', read)).toThrow(/partials/);
  });
  it('stops include cycles', () => {
    expect(() => renderIncludes('<!-- @include partials/loop.html -->', read)).toThrow(/deeper/);
  });
  it('surfaces a missing partial', () => {
    expect(() => renderIncludes('<!-- @include partials/nope.html -->', read)).toThrow(/missing/);
  });
});

describe('renderConditionals', () => {
  const tpl = 'a<!-- @if DOWNLOAD_URL -->SET<!-- @else -->EMPTY<!-- @endif -->b';
  it('takes the else branch for an empty token', () => {
    expect(renderConditionals(tpl, tokens)).toBe('aEMPTYb');
  });
  it('takes the first branch for a set token', () => {
    expect(renderConditionals(tpl, { DOWNLOAD_URL: 'https://x.test/a.msi' })).toBe('aSETb');
  });
  it('works without an else branch', () => {
    expect(renderConditionals('<!-- @if YEAR -->y<!-- @endif -->', tokens)).toBe('y');
    expect(renderConditionals('<!-- @if NOPE -->y<!-- @endif -->', tokens)).toBe('');
  });
});

describe('renderPage', () => {
  it('runs includes, conditionals and tokens together', () => {
    const html =
      '<!-- @include partials/head.html title="T" path="/a/" --><p>© {{YEAR}}</p>' +
      '<!-- @if DOWNLOAD_URL -->dl<!-- @else -->soon<!-- @endif -->';
    expect(renderPage(html, read, tokens)).toBe(
      '<title>T</title><link rel="canonical" href="https://example.test/a/"><p>© 2026</p>soon',
    );
  });
  it('fails on an unknown token so typos break the build', () => {
    expect(() => renderPage('{{SITE_ULR}}', read, tokens, 'index.html')).toThrow(
      /Unknown template token\(s\) in index.html: \{\{SITE_ULR\}\}/,
    );
  });
  it('fails when a partial param is not given', () => {
    expect(() => renderPage('<!-- @include partials/head.html -->', read, tokens)).toThrow(
      /\{\{title\}\}/,
    );
  });
  it('leaves single braces (JSON-LD) alone', () => {
    const json = '<script type="application/ld+json">{"a":{"b":"{{SITE_URL}}"}}</script>';
    expect(renderPage(json, read, tokens)).toBe(
      '<script type="application/ld+json">{"a":{"b":"https://example.test"}}</script>',
    );
  });
});

describe('renderText', () => {
  it('fills tokens in text files', () => {
    expect(renderText('Sitemap: {{SITE_URL}}/sitemap.xml', tokens, 'robots.txt')).toBe(
      'Sitemap: https://example.test/sitemap.xml',
    );
  });
  it('rejects unknown tokens', () => {
    expect(() => renderText('{{NOPE}}', tokens, 'llms.txt')).toThrow(/llms.txt/);
  });
});

describe('renderSitemap', () => {
  const pages = [
    { path: '/', inSitemap: true, changefreq: 'weekly', priority: 1 },
    { path: '/privacy/', inSitemap: true, changefreq: 'yearly', priority: 0.4 },
    { path: '/404', inSitemap: false, changefreq: 'yearly', priority: 0 },
  ];
  it('lists only sitemap pages with absolute URLs', () => {
    const xml = renderSitemap('https://example.test/', pages, '2026-12-14');
    expect(xml).toContain('<loc>https://example.test/</loc>');
    expect(xml).toContain('<loc>https://example.test/privacy/</loc>');
    expect(xml).not.toContain('404');
    expect(xml).toContain('<priority>1.0</priority>');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
  it('escapes XML special characters', () => {
    const xml = renderSitemap('https://a.test/?x=1&y=2', pages.slice(0, 1), '2026-12-14');
    expect(xml).toContain('https://a.test/?x=1&amp;y=2/');
  });
});
