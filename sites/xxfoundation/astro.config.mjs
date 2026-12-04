// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { rehypeSafeLinks } from '@xx/design/markdown/safe-links.ts';

/** @param {string} file */
const readList = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
/** @type {{ from: string; to: string; note?: string }[]} */
const redirectList = [...readList('./redirects.json'), ...readList('./redirects-stage1-lang.json')];
// File-like old addresses (/x.pdf) are served as copies of their document (tools/migrate/redirects.ts), not as pages.
const redirects = Object.fromEntries(redirectList.filter((r) => r.note !== 'copy').map((r) => [r.from, r.to]));
// Domains the foundation no longer controls: Markdown auto-links must not link to them.
const badDestinations = JSON.parse(readFileSync(new URL('../../tools/migrate/data/bad-destinations.json', import.meta.url), 'utf8'));
const notInSitemap = new Set([...redirectList.map((r) => r.from), '/404/']);

export default defineConfig({
  site: 'https://xxfoundation.org',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Keep the old sites' punctuation exactly: no curly quotes, ellipses or (c)→©.
  markdown: { smartypants: false, rehypePlugins: [rehypeSafeLinks(badDestinations)] },
  redirects,
  vite: { plugins: [tailwindcss()] },
  integrations: [sitemap({ filter: (page) => !notInSitemap.has(new URL(page).pathname) })],
});
