import type { InventoryItem } from './inventory.ts';
import { buildMenusFrom, combineMenus, followForwards, pruneMenu, type NavRow } from './menus.ts';

const page = (id: number, path: string, title: string): InventoryItem => ({
  id, type: 'page', slug: path.replace(/\//g, ''), path, title, date: '', modified: '', seoTitle: title, seoDescription: '', inSitemap: true,
});
const row = (over: Partial<NavRow>): NavRow => ({ id: 0, menu: 'Main', title: '', order: 0, type: 'custom', objectId: 0, url: '', parent: 0, ...over });

test('menus nest children, resolve pages and drop dangerous links', () => {
  const rows = [
    row({ id: 1, title: 'Nodes', order: 1, type: 'post_type', objectId: 100 }),
    row({ id: 2, title: 'Run', order: 2, url: 'https://xx.network/nodes/', parent: 1 }),
    row({ id: 3, title: 'Phoenixx', order: 3, url: 'https://phoenixx.io' }),
  ];
  expect(buildMenusFrom(rows, [page(100, '/nodes/', 'Nodes')], 'xxn')).toEqual({
    Main: [{ label: 'Nodes', href: '/nodes/', children: [{ label: 'Run', href: '/nodes/', children: [] }] }],
  });
});

test('a page item without its own label takes the page title; unpublished pages are dropped', () => {
  const rows = [
    row({ id: 1, order: 2, type: 'post_type', objectId: 100 }),
    row({ id: 2, title: 'Gone', order: 1, type: 'post_type', objectId: 999 }),
  ];
  expect(buildMenusFrom(rows, [page(100, '/faq/', 'FAQ')], 'xxn')).toEqual({ Main: [{ label: 'FAQ', href: '/faq/', children: [] }] });
});

test('several footer menus combine in order without duplicate links', () => {
  const a = { label: 'Home', href: '/', children: [] };
  const b = { label: 'FAQ', href: '/faq/', children: [] };
  expect(combineMenus({ One: [a, b], Two: [{ ...b, label: 'FAQ again' }, { label: 'Forum', href: 'https://forum.xx.network/', children: [] }] }, ['One', 'Two', 'Missing'])).toEqual([
    a, b, { label: 'Forum', href: 'https://forum.xx.network/', children: [] },
  ]);
});

test('menu items whose page is not live are pruned; empty dropdowns go too', () => {
  const live = new Set(['/entity/', '/research/']);
  const items = [
    { label: 'Entity', href: '/entity/', children: [] },
    { label: 'Directory', href: '/directory/', children: [] },
    { label: 'Forum', href: 'https://forum.xx.network/', children: [] },
    { label: 'More', href: '#', children: [{ label: 'Gone', href: '/gone/', children: [] }] },
    { label: 'About', href: '#', children: [{ label: 'Research', href: '/research/', children: [] }] },
  ];
  expect(pruneMenu(items, (h) => live.has(h))).toEqual([
    { label: 'Entity', href: '/entity/', children: [] },
    { label: 'Forum', href: 'https://forum.xx.network/', children: [] },
    { label: 'About', href: '#', children: [{ label: 'Research', href: '/research/', children: [] }] },
  ]);
});

test('menu items for a merged page follow its forward to the section, instead of being pruned', () => {
  const items = [
    { label: 'About XX', href: '#', children: [{ label: 'Mission', href: '/mission/', children: [] }, { label: 'cMixx', href: '/cmixx/', children: [] }] },
    { label: 'Community', href: '/welcome/', children: [] },
    { label: 'Old', href: '/old/', children: [] },
  ];
  const forwards = new Map([['/mission/', '/#our-mission'], ['/welcome/', '/#join-xx']]);
  expect(followForwards(items, forwards)).toEqual([
    { label: 'About XX', href: '#', children: [{ label: 'Mission', href: '/#our-mission', children: [] }, { label: 'cMixx', href: '/cmixx/', children: [] }] },
    { label: 'Community', href: '/#join-xx', children: [] },
    { label: 'Old', href: '/old/', children: [] },
  ]);
});
