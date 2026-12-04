import type { Block } from './elementor.ts';
import { relinkBlocks, resolveInternal } from './relink.ts';

const live = new Set(['/xx-grants-program-reboot/', '/new-xx-explorer-released/', '/nodes/']);
const redirects = new Map([['/new-xx-explorer/', '/new-xx-explorer-released/'], ['/blog/xx-grants-program-reboot/', '/xx-grants-program-reboot/']]);
const ctx = { site: 'xxf' as const, live, redirects };

test('internal links resolve through redirects and old post prefixes', () => {
  expect(resolveInternal('/blog/xx-grants-program-reboot/', ctx)).toBe('/xx-grants-program-reboot/');
  expect(resolveInternal('/archive/new-xx-explorer/', ctx)).toBe('/new-xx-explorer-released/');
  expect(resolveInternal('/nodes/#run', ctx)).toBe('/nodes/#run');
  expect(resolveInternal('/unknown/', ctx)).toBe('/unknown/');
  expect(resolveInternal('https://votexx.org/', ctx)).toBe('https://votexx.org/');
});

test('links inside blocks are rewritten', () => {
  const blocks: Block[] = [
    { kind: 'button', text: 'Learn More', href: '/archive/new-xx-explorer/' },
    { kind: 'text', html: '<p>See <a href="/blog/xx-grants-program-reboot/">grants</a>.</p>' },
    { kind: 'list', items: [{ text: 'n', href: '/nodes/' }] },
  ];
  expect(relinkBlocks(blocks, ctx)).toEqual([
    { kind: 'button', text: 'Learn More', href: '/new-xx-explorer-released/' },
    { kind: 'text', html: '<p>See <a href="/xx-grants-program-reboot/">grants</a>.</p>' },
    { kind: 'list', items: [{ text: 'n', href: '/nodes/' }] },
  ]);
});
