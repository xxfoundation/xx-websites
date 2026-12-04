// The build step that writes each language's copy of every indexable page: dist/<code>/<path>/index.html.
// Run from a site's folder after `astro build`: node ../../tools/i18n/localize.ts
// Text with no valid translation stays English; the count is printed and the segments are listed in
// .check/i18n-missing.txt (check-i18n --coverage fails until they are translated).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCALES, splitLocale } from '../../packages/design/src/i18n.ts';
import { pagePaths } from '../hosting/serve-config.ts';
import { localizedPaths } from '../migrate/paths.ts';
import { REPO_ROOT, SITES } from '../migrate/sites.ts';
import type { SiteId } from '../migrate/types.ts';
import { dictionaryFile, readDictionary, type Dictionary } from './dictionary.ts';
import glossary from './glossary.json' with { type: 'json' };
import { localizePage, type LocalizeContext } from './localize-page.ts';

const noindex = (html: string) => /<meta name="robots" content="noindex"/.test(html);
const pageFile = (dist: string, path: string) => join(dist, path, 'index.html');

/** English pages that get language copies: every page in dist except forward pages, the 404 page and language folders. */
export function indexablePages(dist: string): string[] {
  const paths = [...(existsSync(join(dist, 'index.html')) ? ['/'] : []), ...pagePaths(dist).map((p) => `${p}/`)];
  return paths.filter((p) => !splitLocale(p).code && !noindex(readFileSync(pageFile(dist, p), 'utf8'))).sort();
}

export function localizeDist(
  dist: string,
  opts: { domain: string; sister: LocalizeContext['sister']; dicts: Partial<Record<string, Dictionary>>; keep: string[]; asIs?: string[] },
): { pages: string[]; fellBack: number; missing: Map<string, string[]> } {
  const pages = indexablePages(dist);
  const own = new Set(pages);
  const missing = new Map<string, string[]>();
  let fellBack = 0;
  const urls: string[] = [];
  for (const locale of LOCALES) {
    const seen = new Set<string>();
    for (const path of pages) {
      const target = pageFile(dist, `/${locale.code}${path}`);
      if (existsSync(target)) throw new Error(`dist/${locale.code}${path} already exists: a redirect still claims a translated address`);
      const html = readFileSync(pageFile(dist, path), 'utf8');
      const siteName = /<meta property="og:site_name" content="([^"]*)"/.exec(html)?.[1] ?? '';
      const out = localizePage(html, path, { locale, domain: opts.domain, siteName, own, sister: opts.sister, dict: opts.dicts[locale.code] ?? {}, keep: opts.keep, asIs: opts.asIs });
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, out.html);
      fellBack += out.missing.length;
      for (const key of out.missing) seen.add(key);
      urls.push(`<url><loc>https://${opts.domain}/${locale.code}${path}</loc></url>`);
    }
    missing.set(locale.code, [...seen]);
  }
  const sitemap = join(dist, 'sitemap-0.xml');
  if (existsSync(sitemap)) writeFileSync(sitemap, readFileSync(sitemap, 'utf8').replace(/<\/urlset>\s*$/, `${urls.join('')}</urlset>`));
  return { pages, fellBack, missing };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = (Object.keys(SITES) as SiteId[]).find((s) => resolve(REPO_ROOT, SITES[s].dir) === process.cwd());
  if (!site) throw new Error('run localize.ts from a site folder (sites/xx-network or sites/xxfoundation)');
  const sister: SiteId = site === 'xxn' ? 'xxf' : 'xxn';
  const dicts = Object.fromEntries(LOCALES.map((l) => [l.code, readDictionary(dictionaryFile(site, l.code))]));
  const result = localizeDist('dist', {
    domain: SITES[site].domain,
    sister: { domain: SITES[sister].domain, paths: new Set(localizedPaths(sister)) },
    dicts,
    keep: glossary.keep,
    asIs: glossary.asIs,
  });
  mkdirSync('.check', { recursive: true });
  writeFileSync('.check/i18n-missing.txt', '');
  for (const [code, keys] of result.missing) for (const key of keys) appendFileSync('.check/i18n-missing.txt', `${code}\t${key}\n`);
  console.log(`localized ${result.pages.length} pages × ${LOCALES.length} languages; ${result.fellBack} segments fell back to English${result.fellBack ? ' (see .check/i18n-missing.txt)' : ''}`);
}
