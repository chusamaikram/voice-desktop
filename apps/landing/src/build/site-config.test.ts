import { describe, expect, it } from 'vitest';
import { pages, readSiteConfig } from '../../site.config';

describe('readSiteConfig', () => {
  it('uses the placeholder origin and /download/ when nothing is set', () => {
    const { siteUrl, tokens } = readSiteConfig({});
    expect(siteUrl).toBe('https://voice.example.com');
    expect(tokens.DOWNLOAD_URL).toBe('');
    expect(tokens.DOWNLOAD_HREF).toBe('/download/');
    expect(tokens.FREE_MIN).toBe('30');
    expect(tokens.PRO_MIN).toBe('600');
  });
  it('trims a trailing slash from SITE_URL', () => {
    expect(readSiteConfig({ SITE_URL: 'https://voice.test///' }).siteUrl).toBe(
      'https://voice.test',
    );
  });
  it('points download buttons at DOWNLOAD_URL once set', () => {
    const { tokens } = readSiteConfig({ DOWNLOAD_URL: ' https://dl.test/Voice-setup.exe ' });
    expect(tokens.DOWNLOAD_HREF).toBe('https://dl.test/Voice-setup.exe');
  });
  it('treats a blank SITE_URL as unset', () => {
    expect(readSiteConfig({ SITE_URL: '  ' }).siteUrl).toBe('https://voice.example.com');
  });
});

describe('pages', () => {
  it('have unique paths and trailing slashes (except 404)', () => {
    const paths = pages.map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const p of pages.filter((x) => x.inSitemap)) expect(p.path.endsWith('/')).toBe(true);
  });
});
