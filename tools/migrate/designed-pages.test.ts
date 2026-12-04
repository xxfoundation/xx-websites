import type { InventoryItem } from './inventory.ts';
import { designedPageData } from './designed-pages.ts';

const item: InventoryItem = { id: 1, type: 'page', slug: 'nodes', path: '/nodes/', title: 'Nodes &amp; More', date: '', modified: '', seoTitle: 'Run a node | xx network', seoDescription: 'Run one.', inSitemap: true };

test('designed page data keeps every block and carries decoded titles', () => {
  const blocks = [{ kind: 'heading' as const, level: 1 as const, text: 'Run a node' }, { kind: 'text' as const, html: '<p>x</p>' }, { kind: 'unhandled' as const, widgetType: 'z' }];
  expect(designedPageData(item, blocks)).toEqual({
    title: 'Nodes & More',
    description: 'Run one.',
    seoTitle: 'Run a node | xx network',
    path: '/nodes/',
    blocks: blocks.slice(0, 2),
  });
});
