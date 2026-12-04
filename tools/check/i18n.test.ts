import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { LOCALES } from '../../packages/design/src/i18n.ts';
import { i18nProblems } from './i18n.ts';

const alts = (path: string) =>
  [`<link rel="alternate" hreflang="en" href="https://xx.network${path}">`, ...LOCALES.map((l) => `<link rel="alternate" hreflang="${l.lang}" href="https://xx.network/${l.code}${path}">`), `<link rel="alternate" hreflang="x-default" href="https://xx.network${path}">`].join('');
const page = (lang: string, url: string, path: string, body = '') =>
  `<!doctype html><html lang="${lang}"><head><link rel="canonical" href="${url}">${alts(path)}<meta property="og:url" content="${url}"></head><body>${body}</body></html>`;

function setup(): { dist: string; put: (rel: string, html: string) => void } {
  const dist = mkdtempSync(join(tmpdir(), 'i18n-'));
  const put = (rel: string, html: string) => { mkdirSync(dirname(join(dist, rel)), { recursive: true }); writeFileSync(join(dist, rel), html); };
  for (const p of ['/', '/nodes/']) {
    put(`${p}index.html`, page('en', `https://xx.network${p}`, p, '<a href="/nodes/">n</a>'));
    for (const l of LOCALES) put(`${l.code}${p}index.html`, page(l.lang, `https://xx.network/${l.code}${p}`, p, `<a href="/${l.code}/nodes/">n</a>`));
  }
  put('pagefind/pagefind-entry.json', JSON.stringify({ languages: Object.fromEntries(['en', ...LOCALES.map((l) => l.lang.toLowerCase())].map((k) => [k, {}])) }));
  return { dist, put };
}

test('a complete translated site has no problems', () => {
  const { dist } = setup();
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toEqual([]);
});

test('a missing language copy is reported', () => {
  const { dist, put } = setup();
  put('de/nodes/index.html', '');
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toContain('/de/nodes/: no translated page');
});

test('a wrong html lang or canonical address is reported', () => {
  const { dist, put } = setup();
  put('ja/index.html', page('en', 'https://xx.network/', '/'));
  const problems = i18nProblems(dist, 'xx.network', ['/', '/nodes/']);
  expect(problems).toContain('/ja/: lang is "en", not "ja"');
  expect(problems).toContain('/ja/: canonical is https://xx.network/, not https://xx.network/ja/');
});

test('an incomplete set of language alternates is reported', () => {
  const { dist, put } = setup();
  put('es/nodes/index.html', page('es', 'https://xx.network/es/nodes/', '/nodes/').replace(/<link rel="alternate" hreflang="ko"[^>]*>/, ''));
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toContain('/es/nodes/: 10 language alternates, not 11');
});

test('a link to an English page left on a translated page is reported', () => {
  const { dist, put } = setup();
  put('ru/index.html', page('ru', 'https://xx.network/ru/', '/', '<a href="/nodes/">n</a><a href="/wp-content/a.pdf">pdf</a><a href="/nodes/" hreflang="en">English</a>'));
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toEqual(['/ru/: links to the English page /nodes/']);
});

test('a language missing from the search index is reported (search would silently use English)', () => {
  const { dist, put } = setup();
  put('pagefind/pagefind-entry.json', JSON.stringify({ languages: { en: {}, de: {} } }));
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toContain('search: no index for pt-BR');
});

test('the 404 page has no language links (it has no translated copies)', () => {
  const { dist, put } = setup();
  put('404.html', `<!doctype html><html lang="en"><head>${alts('/404/')}</head><body></body></html>`);
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toContain('/404.html: has language links, but no translated copies');
});

test('a translated page whose language switcher does not mark its own language is reported', () => {
  const { dist, put } = setup();
  const switcher = (current: string) => `<ul translate="no"><a href="/nodes/" hreflang="en">English</a><a href="/de/nodes/" hreflang="de"${current === 'de' ? ' aria-current="page"' : ''}>Deutsch</a></ul>`;
  put('de/nodes/index.html', page('de', 'https://xx.network/de/nodes/', '/nodes/', switcher('de')));
  put('de/index.html', page('de', 'https://xx.network/de/', '/', switcher('en')));
  expect(i18nProblems(dist, 'xx.network', ['/', '/nodes/'])).toEqual(['/de/: the language switcher does not mark de as current']);
});
