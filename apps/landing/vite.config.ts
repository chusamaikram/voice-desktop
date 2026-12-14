import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { pages, readSiteConfig } from './site.config.ts';
import { renderPage, renderSitemap, renderText } from './src/build/html.ts';

const root = import.meta.dirname;
const { siteUrl, tokens } = readSiteConfig();

/** Text files generated with site tokens (they need the real SITE_URL). */
const textFiles: Record<string, () => string> = {
  'robots.txt': () =>
    renderText(readFileSync(resolve(root, 'src/text/robots.txt'), 'utf8'), tokens, 'robots.txt'),
  'llms.txt': () =>
    renderText(readFileSync(resolve(root, 'src/text/llms.txt'), 'utf8'), tokens, 'llms.txt'),
  'sitemap.xml': () => renderSitemap(siteUrl, pages, tokens.LAST_UPDATED ?? ''),
};

/**
 * In-repo plugin: shared partials, site tokens and generated text files.
 * The logic lives in src/build/html.ts (unit-tested); this only wires it up.
 */
function sitePages(): Plugin {
  const readPartial = (p: string) => readFileSync(resolve(root, p), 'utf8');
  return {
    name: 'voice-site-pages',
    transformIndexHtml: {
      order: 'pre',
      handler: (html, ctx) => renderPage(html, readPartial, tokens, ctx.path),
    },
    configureServer(server) {
      server.watcher.add(resolve(root, 'partials'));
      server.watcher.on('change', (file) => {
        if (file.replace(/\\/g, '/').includes('/partials/'))
          server.ws.send({ type: 'full-reload' });
      });
      server.middlewares.use((req, res, next) => {
        const name = req.url?.replace(/^\//, '').split('?')[0] ?? '';
        const render = textFiles[name];
        if (!render) return next();
        res.setHeader('Content-Type', name.endsWith('.xml') ? 'application/xml' : 'text/plain');
        res.end(render());
      });
    },
    generateBundle() {
      for (const [fileName, render] of Object.entries(textFiles)) {
        this.emitFile({ type: 'asset', fileName, source: render() });
      }
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  plugins: [sitePages(), tailwindcss()],
  server: {
    port: 5180,
    strictPort: true,
    host: '127.0.0.1',
    // Same layout as production: landing at /, dashboard at /admin. Requests
    // for /admin go to the dashboard dev server (npm run dev:dashboard).
    proxy: { '/admin': { target: 'http://127.0.0.1:5173', ws: true } },
  },
  preview: { port: 5181, strictPort: true, host: '127.0.0.1' },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: Object.fromEntries(
        pages.map((p) => [
          p.file.replace(/(\/index)?\.html$/, '') || 'index',
          resolve(root, p.file),
        ]),
      ),
    },
  },
});
