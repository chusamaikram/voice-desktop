/**
 * Pure string helpers behind the site's tiny Vite plugin (see vite.config.ts).
 * No file system access here, so every rule is unit-tested.
 *
 * Supported syntax in HTML pages and partials:
 *   <!-- @include partials/head.html title="..." path="/download/" -->
 *       Inlines a partial. Attributes become `{{title}}`, `{{path}}` inside it.
 *   <!-- @if DOWNLOAD_URL --> ... <!-- @else --> ... <!-- @endif -->
 *       Keeps the first branch when the token is non-empty. Not nestable.
 *   {{SITE_URL}}
 *       Upper-case site tokens from site.config.ts.
 * Any `{{...}}` left over after rendering is an error, so typos fail the build.
 */

export type PartialReader = (path: string) => string;

const INCLUDE_RE = /<!--\s*@include\s+(\S+)((?:\s+[a-z][\w-]*="[^"]*")*)\s*-->/g;
const PARAM_RE = /([a-z][\w-]*)="([^"]*)"/g;
const PARTIAL_PATH_RE = /^partials\/[a-z0-9-]+\.html$/;
const IF_RE = /<!--\s*@if\s+([A-Z][A-Z0-9_]*)\s*-->([\s\S]*?)<!--\s*@endif\s*-->/g;
const ELSE_RE = /<!--\s*@else\s*-->/;
const TOKEN_RE = /\{\{\s*([A-Za-z][\w-]*)\s*\}\}/g;
const MAX_DEPTH = 5;

export function parseParams(raw: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const m of raw.matchAll(PARAM_RE)) {
    const [, key, value] = m;
    if (key !== undefined && value !== undefined) params[key] = value;
  }
  return params;
}

/** Replace `{{key}}` for keys present in `values`; leave other tokens alone. */
export function fillTokens(text: string, values: Record<string, string>): string {
  return text.replace(TOKEN_RE, (whole, key: string) =>
    Object.hasOwn(values, key) ? (values[key] ?? '') : whole,
  );
}

export function renderIncludes(html: string, read: PartialReader, depth = 0): string {
  if (depth > MAX_DEPTH) throw new Error(`@include nested deeper than ${MAX_DEPTH} levels`);
  return html.replace(INCLUDE_RE, (_whole, path: string, rawParams: string) => {
    if (!PARTIAL_PATH_RE.test(path)) {
      throw new Error(`@include path must look like partials/name.html, got "${path}"`);
    }
    const body = fillTokens(read(path), parseParams(rawParams));
    return renderIncludes(body, read, depth + 1);
  });
}

export function renderConditionals(html: string, tokens: Record<string, string>): string {
  return html.replace(IF_RE, (_whole, name: string, body: string) => {
    const [whenSet = '', whenEmpty = ''] = body.split(ELSE_RE);
    return tokens[name] ? whenSet : whenEmpty;
  });
}

export function assertNoTokensLeft(text: string, where: string): void {
  const left = [...text.matchAll(TOKEN_RE)].map((m) => m[0]);
  if (left.length > 0) {
    throw new Error(`Unknown template token(s) in ${where}: ${[...new Set(left)].join(', ')}`);
  }
}

/** Full page render: includes, then conditionals, then site tokens. */
export function renderPage(
  html: string,
  read: PartialReader,
  tokens: Record<string, string>,
  where = 'page',
): string {
  const out = fillTokens(renderConditionals(renderIncludes(html, read), tokens), tokens);
  assertNoTokensLeft(out, where);
  return out;
}

/** Plain text files (robots.txt, llms.txt): site tokens only. */
export function renderText(text: string, tokens: Record<string, string>, where: string): string {
  const out = fillTokens(text, tokens);
  assertNoTokensLeft(out, where);
  return out;
}

export interface SitemapEntry {
  path: string;
  inSitemap: boolean;
  changefreq: string;
  priority: number;
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderSitemap(siteUrl: string, pages: SitemapEntry[], lastmod: string): string {
  const base = siteUrl.replace(/\/+$/, '');
  const urls = pages
    .filter((p) => p.inSitemap)
    .map(
      (p) =>
        `  <url>\n    <loc>${xmlEscape(base + p.path)}</loc>\n    <lastmod>${xmlEscape(lastmod)}</lastmod>\n` +
        `    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority.toFixed(1)}</priority>\n  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
