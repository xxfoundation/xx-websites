import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import glossary from './glossary.json' with { type: 'json' };
import { localizeDist } from './localize.ts';

const page = (path: string, body: string, noindex = false) =>
  `<!doctype html><html lang="en"><head><title>T | xx network</title><link rel="canonical" href="https://xx.network${path}">${noindex ? '<meta name="robots" content="noindex">' : ''}<meta property="og:site_name" content="xx network"></head><body>${body}</body></html>`;

function fixture(): string {
  const dist = mkdtempSync(join(tmpdir(), 'dist-'));
  const put = (rel: string, html: string) => { mkdirSync(dirname(join(dist, rel)), { recursive: true }); writeFileSync(join(dist, rel), html); };
  put('index.html', page('/', '<p>Welcome.</p><a href="/nodes/">Nodes</a>'));
  put('nodes/index.html', page('/nodes/', '<p>Run a node.</p>'));
  put('old/index.html', page('/old/', '<p>Moved.</p>', true));
  put('404.html', page('/404/', '<p>Not here.</p>', true));
  put('sitemap-0.xml', '<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://xx.network/</loc></url></urlset>');
  return dist;
}

const options = (dicts = {}) => ({ domain: 'xx.network', sister: { domain: 'xxfoundation.org', paths: new Set<string>() }, dicts, keep: glossary.keep });

test('every indexable page gets a copy per language; forward pages and the 404 page do not', () => {
  const dist = fixture();
  const result = localizeDist(dist, options({ de: { 'Welcome.': { t: 'Willkommen.', src: 'machine' } } }));
  expect(result.pages).toEqual(['/', '/nodes/']);
  expect(readFileSync(join(dist, 'de/index.html'), 'utf8')).toContain('<p>Willkommen.</p><a href="/de/nodes/">');
  expect(existsSync(join(dist, 'zh/nodes/index.html'))).toBe(true);
  expect(existsSync(join(dist, 'de/old/index.html'))).toBe(false);
});

test('with no translations the build still succeeds, falls back to English and counts what fell back', () => {
  const dist = fixture();
  const result = localizeDist(dist, options());
  expect(readFileSync(join(dist, 'ja/nodes/index.html'), 'utf8')).toContain('<p>Run a node.</p>');
  // Per language: "T" twice (two titles), "Welcome.", "Nodes", "Run a node." = 5 segments, 9 languages.
  expect(result.fellBack).toBe(45);
  expect(result.missing.get('ja')).toEqual(['T', 'Welcome.', 'Nodes', 'Run a node.']);
});

test('the sitemap lists every language copy', () => {
  const dist = fixture();
  localizeDist(dist, options());
  const xml = readFileSync(join(dist, 'sitemap-0.xml'), 'utf8');
  expect(xml).toContain('<url><loc>https://xx.network/de/</loc></url>');
  expect(xml).toContain('<url><loc>https://xx.network/uk/nodes/</loc></url>');
  expect(xml).not.toContain('https://xx.network/de/old/');
  expect(xml.endsWith('</urlset>')).toBe(true);
});

test('a language folder that already holds a page stops the build (a forward would be overwritten)', () => {
  const dist = fixture();
  mkdirSync(join(dist, 'de/nodes'), { recursive: true });
  writeFileSync(join(dist, 'de/nodes/index.html'), '<meta http-equiv="refresh" content="0;url=/nodes/">');
  expect(() => localizeDist(dist, options())).toThrow(/de\/nodes/);
});
