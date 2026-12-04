import { rehypeSafeLinks } from './safe-links.ts';

test('auto-linked URLs to dangerous destinations are unwrapped to their text', () => {
  const tree = {
    type: 'root',
    children: [{ type: 'element', tagName: 'p', properties: {}, children: [
      { type: 'text', value: 'See ' },
      { type: 'element', tagName: 'a', properties: { href: 'https://sale.xx-coin.io' }, children: [{ type: 'text', value: 'https://sale.xx-coin.io' }] },
      { type: 'element', tagName: 'a', properties: { href: 'https://forum.xx.network/' }, children: [{ type: 'text', value: 'forum' }] },
    ] }],
  };
  rehypeSafeLinks({ hosts: ['sale.xx-coin.io'] })()(tree);
  const p = (tree.children[0] as any).children;
  expect(p.map((c: any) => c.type === 'text' ? c.value : c.tagName)).toEqual(['See ', 'https://sale.xx-coin.io', 'a']);
});
