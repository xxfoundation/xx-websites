import type { SiteConfig } from './config.ts';
import { alternates, canonical, metaDescription, pageTitle } from './seo.ts';

const xxn = { name: 'xx network', domain: 'xx.network' } as SiteConfig;

test('page titles carry the site name once', () => {
  expect(pageTitle('Nodes', xxn)).toBe('Nodes | xx network');
  expect(pageTitle('Home', xxn, '/')).toBe('xx network');
  expect(pageTitle('Nodes - xx network', xxn)).toBe('Nodes - xx network');
});

test('canonical addresses use the real domain', () => {
  expect(canonical('/nodes/', xxn)).toBe('https://xx.network/nodes/');
});

test('meta descriptions fall back to the opening text, cut at a word', () => {
  expect(metaDescription('Given.', 'Ignored')).toBe('Given.');
  expect(metaDescription('', 'Short text.')).toBe('Short text.');
  const long = 'word '.repeat(60).trim();
  const d = metaDescription('', long);
  expect(d.length).toBeLessThanOrEqual(156);
  expect(d.endsWith('…')).toBe(true);
  expect(d).not.toMatch(/wor…$/);
});

test("a home page keeps a custom title that already names the site", () => {
  expect(pageTitle('Quantum Resistant Decentralized Mixnet with Blockchain | xx network', xxn, '/')).toBe('Quantum Resistant Decentralized Mixnet with Blockchain | xx network');
});

test('every page lists its versions in English, the nine languages and a default', () => {
  const links = alternates('/nodes/', xxn);
  expect(links).toHaveLength(11);
  expect(links[0]).toEqual({ hreflang: 'en', href: 'https://xx.network/nodes/' });
  expect(links).toContainEqual({ hreflang: 'pt-BR', href: 'https://xx.network/pt/nodes/' });
  expect(links).toContainEqual({ hreflang: 'zh-CN', href: 'https://xx.network/zh/nodes/' });
  expect(links.at(-1)).toEqual({ hreflang: 'x-default', href: 'https://xx.network/nodes/' });
});
