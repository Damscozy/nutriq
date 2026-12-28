import { rmSync } from 'node:fs';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defineConfig } from 'vitest/config';

import { Legal } from './src/Legal';
import { Page } from './src/Page';
import { site } from './src/site';

const outDir = '../../services/api/cloudflare/public';

/** Writes each page into its HTML file while building, so phones and search engines get finished HTML and no React. */
const page = {
  name: 'nutriq-page',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string, { path }: { path: string }) => {
      const body = path === '/privacy.html' || path === '/terms.html' ? createElement(Legal, { doc: path === '/terms.html' ? 'terms' : 'privacy' }) : createElement(Page);
      return html.replaceAll('%SITE_URL%', site.url).replace('<!--page-->', () => renderToStaticMarkup(body));
    },
  },
};

/** The Worker's folder also holds the emails' pictures and the dashboard, so only these pages' own files are cleared. */
const clean = {
  name: 'nutriq-clean',
  apply: 'build' as const,
  buildStart: () => rmSync(`${outDir}/landing`, { recursive: true, force: true }),
};

export default defineConfig({
  plugins: [clean, page],
  build: {
    outDir,
    rolldownOptions: { input: ['index.html', 'privacy.html', 'terms.html'] },
    emptyOutDir: false,
    assetsDir: 'landing',
    // The pages' Content-Security-Policy allows files from this address only, so nothing may be inlined.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  server: { port: 5175 },
  test: { environment: 'jsdom' },
});
