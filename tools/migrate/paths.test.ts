import { blogPaths, currentPaths, droppedPaths, LANGS, localizedPaths, newPostPaths } from './paths.ts';

test('LANGS are the locale address codes', () => {
  expect(LANGS).toEqual(['de', 'es', 'ja', 'ko', 'pt', 'ru', 'tr', 'uk', 'zh']);
});

test('localized pages: current pages, blog posts, the blog list and search, never a dropped page', () => {
  const xxn = localizedPaths('xxn');
  for (const p of ['/', '/blog/', '/search/', '/nodes/', '/blog/the-xx-coin-what-is-it/']) expect(xxn).toContain(p);
  expect(xxn).not.toContain('/mission/');
  expect(xxn).toEqual([...new Set(xxn)].sort());
  const xxf = localizedPaths('xxf');
  for (const p of ['/', '/search/', '/overview/', '/2022-xx-grants-program/']) expect(xxf).toContain(p);
  for (const d of droppedPaths('xxf')) expect(xxf).not.toContain(d);
});

test('the moved page lists still answer as before', () => {
  expect(currentPaths('xxn')).toContain('/faq/');
  expect(blogPaths('xxf')).toContain('/2022-xx-grants-program/');
});

test('new posts (sites/<site>/posts/) are blog posts, listed by their own address', () => {
  expect(newPostPaths('xxn')).toEqual(['/blog/one-node-per-ip-address-in-each-cmixx-team/']);
  for (const p of newPostPaths('xxn')) expect(blogPaths('xxn')).toContain(p);
  expect(newPostPaths('xxf')).toEqual([]);
});
