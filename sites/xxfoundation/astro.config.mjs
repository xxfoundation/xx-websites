// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://xxfoundation.org',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Keep the old sites' punctuation exactly: no curly quotes, ellipses or (c)→©.
  markdown: { smartypants: false },
  vite: { plugins: [tailwindcss()] },
  integrations: [sitemap()],
});
