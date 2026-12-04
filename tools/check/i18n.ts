// Structure checks for the translated copies of a built site.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'node-html-parser';
import { LOCALES, splitLocale } from '../../packages/design/src/i18n.ts';

const file = (dist: string, path: string) => join(dist, path, 'index.html');
const read = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : '');

/** Problems with the language copies of `english` pages (addresses ending in /), the alternates and search. */
export function i18nProblems(dist: string, domain: string, english: string[]): string[] {
  const problems: string[] = [];
  const own = new Set(english);
  const exists = (href: string) => {
    const url = new URL(href);
    return url.hostname === domain && read(file(dist, url.pathname)) !== '';
  };
  const checkAlternates = (address: string, doc: ReturnType<typeof parse>) => {
    const alternates = doc.querySelectorAll('link[rel="alternate"][hreflang]');
    if (alternates.length !== LOCALES.length + 2) problems.push(`${address}: ${alternates.length} language alternates, not ${LOCALES.length + 2}`);
    for (const a of alternates) if (!exists(a.getAttribute('href') ?? '')) problems.push(`${address}: language alternate ${a.getAttribute('href')} has no page`);
  };
  for (const path of english) checkAlternates(path, parse(read(file(dist, path))));
  for (const locale of LOCALES)
    for (const path of english) {
      const address = `/${locale.code}${path}`;
      const html = read(file(dist, address));
      if (!html) { problems.push(`${address}: no translated page`); continue; }
      const doc = parse(html);
      const lang = doc.querySelector('html')?.getAttribute('lang');
      if (lang !== locale.lang) problems.push(`${address}: lang is "${lang}", not "${locale.lang}"`);
      const url = `https://${domain}${address}`;
      const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href');
      if (canonical !== url) problems.push(`${address}: canonical is ${canonical}, not ${url}`);
      const ogUrl = doc.querySelector('meta[property="og:url"]')?.getAttribute('content');
      if (ogUrl !== url) problems.push(`${address}: og:url is ${ogUrl}, not ${url}`);
      checkAlternates(address, doc);
      const english = new Set<string>();
      for (const a of doc.querySelectorAll('a[href]')) {
        if (a.hasAttribute('hreflang')) continue;
        let target: URL;
        try { target = new URL(a.getAttribute('href') ?? '', `https://${domain}${address}`); } catch { continue; }
        if (target.hostname === domain && !splitLocale(target.pathname).code && own.has(target.pathname)) english.add(target.pathname);
      }
      for (const p of english) problems.push(`${address}: links to the English page ${p}`);
      const current = doc.querySelector(`a[hreflang="${locale.lang}"]`);
      if (current && current.getAttribute('aria-current') !== 'page') problems.push(`${address}: the language switcher does not mark ${locale.code} as current`);
    }
  if (/hreflang=/.test(read(join(dist, '404.html')))) problems.push('/404.html: has language links, but no translated copies');
  const entry = read(join(dist, 'pagefind', 'pagefind-entry.json'));
  const languages = new Set(Object.keys(entry ? (JSON.parse(entry).languages ?? {}) : {}));
  for (const { lang } of LOCALES) {
    const key = lang.toLowerCase();
    if (!languages.has(key) && !languages.has(key.split('-')[0]!)) problems.push(`search: no index for ${lang}`);
  }
  return problems;
}
