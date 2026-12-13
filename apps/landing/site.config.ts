/**
 * Single source of truth for values baked into the static site at build time.
 * Every `{{TOKEN}}` in the HTML partials and pages is replaced from `tokens`.
 *
 * Nothing here is secret: the site is public, static HTML.
 */

export interface SitePage {
  /** Path as served, always with a trailing slash ("/" for home). */
  path: string;
  /** HTML entry relative to apps/landing. */
  file: string;
  /** Included in sitemap.xml. 404 is not. */
  inSitemap: boolean;
  changefreq: 'weekly' | 'monthly' | 'yearly';
  priority: number;
}

/**
 * Public origin of the site, no trailing slash.
 * PLACEHOLDER: `https://voice.example.com` is not a real domain. Set SITE_URL in
 * the Render service once the domain is decided (plan 0006, open decision 2).
 */
const DEFAULT_SITE_URL = 'https://voice.example.com';

export function readSiteConfig(env: Record<string, string | undefined> = process.env) {
  const siteUrl = (env.SITE_URL?.trim() || DEFAULT_SITE_URL).replace(/\/+$/, '');
  // Empty until a signed Windows installer is published. While empty every
  // download button points at /download/, which says the installer is coming soon.
  const downloadUrl = env.DOWNLOAD_URL?.trim() ?? '';

  const tokens: Record<string, string> = {
    SITE_URL: siteUrl,
    DOWNLOAD_URL: downloadUrl,
    DOWNLOAD_HREF: downloadUrl || '/download/',
    YEAR: String(new Date().getUTCFullYear()),
    // Daily dictation minutes per plan. Keep in step with the server's plan
    // limits (dashboard > Configuration) until GET /v1/public/config exists.
    FREE_MIN: '30',
    PRO_MIN: '600',
    SHORTCUT: 'Ctrl+Shift+Space',
    LAST_UPDATED: '2026-12-14',
  };

  return { siteUrl, downloadUrl, tokens };
}

export const pages: SitePage[] = [
  { path: '/', file: 'index.html', inSitemap: true, changefreq: 'weekly', priority: 1 },
  {
    path: '/download/',
    file: 'download/index.html',
    inSitemap: true,
    changefreq: 'weekly',
    priority: 0.9,
  },
  {
    path: '/changelog/',
    file: 'changelog/index.html',
    inSitemap: true,
    changefreq: 'weekly',
    priority: 0.6,
  },
  {
    path: '/security/',
    file: 'security/index.html',
    inSitemap: true,
    changefreq: 'monthly',
    priority: 0.5,
  },
  {
    path: '/privacy/',
    file: 'privacy/index.html',
    inSitemap: true,
    changefreq: 'yearly',
    priority: 0.4,
  },
  {
    path: '/terms/',
    file: 'terms/index.html',
    inSitemap: true,
    changefreq: 'yearly',
    priority: 0.3,
  },
  { path: '/404', file: '404.html', inSitemap: false, changefreq: 'yearly', priority: 0 },
];
