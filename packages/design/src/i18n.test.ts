import { LOCALES, LOCALE_CODES, localeOf, localePath, splitLocale } from './i18n.ts';

test('the nine locales of the old sites, in their order, with their address codes', () => {
  expect(LOCALES).toHaveLength(9);
  expect(LOCALE_CODES).toEqual(['de', 'es', 'ja', 'ko', 'pt', 'ru', 'tr', 'uk', 'zh']);
});

test('each locale knows its HTML language, Open Graph locale and old TranslatePress suffix', () => {
  expect(localeOf('pt')).toEqual({ code: 'pt', lang: 'pt-BR', og: 'pt_BR', tp: 'pt_br', name: 'Português' });
  expect(localeOf('zh')).toMatchObject({ lang: 'zh-CN', og: 'zh_CN', tp: 'zh_cn', name: '中文' });
  expect(localeOf('ja')).toMatchObject({ lang: 'ja', og: 'ja_JP', tp: 'ja', name: '日本語' });
  expect(() => localeOf('fa')).toThrow();
});

test('localePath puts a page under a locale; null means English', () => {
  expect(localePath(null, '/nodes/')).toBe('/nodes/');
  expect(localePath('de', '/nodes/')).toBe('/de/nodes/');
  expect(localePath('de', '/')).toBe('/de/');
  expect(localePath('ja', '/#our-mission')).toBe('/ja/#our-mission');
});

test('splitLocale separates a locale prefix from the page address', () => {
  expect(splitLocale('/de/nodes/')).toEqual({ code: 'de', path: '/nodes/' });
  expect(splitLocale('/de/')).toEqual({ code: 'de', path: '/' });
  expect(splitLocale('/zh/blog/x/')).toEqual({ code: 'zh', path: '/blog/x/' });
  expect(splitLocale('/designs/')).toEqual({ code: null, path: '/designs/' });
  expect(splitLocale('/nodes/')).toEqual({ code: null, path: '/nodes/' });
});
