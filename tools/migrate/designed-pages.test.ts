import type { InventoryItem } from './inventory.ts';
import { designedPageData } from './designed-pages.ts';

const item: InventoryItem = { id: 1, type: 'page', slug: 'nodes', path: '/nodes/', title: 'Nodes &amp; More', date: '', modified: '', seoTitle: 'Run a node | xx network', seoDescription: 'Run one.', inSitemap: true };

test('designed page data keeps every block and carries decoded titles', () => {
  const blocks = [{ kind: 'heading' as const, level: 1 as const, text: 'Run a node' }, { kind: 'text' as const, html: '<p>x</p>' }, { kind: 'unhandled' as const, widgetType: 'z' }];
  expect(designedPageData(item, blocks, 'xxn')).toEqual({
    title: 'Nodes & More',
    description: 'Run one.',
    seoTitle: 'Run a node | xx network',
    path: '/nodes/',
    blocks: blocks.slice(0, 2),
  });
});

test('a designed page is cleaned one last time: no scripts, handlers or unsafe link schemes reach the site', () => {
  const blocks = [
    { kind: 'text' as const, html: '<p onclick="x()">Hi <script>alert(1)</script><a href="java&#x09;script:alert(1)">a</a></p>' },
    { kind: 'button' as const, text: 'Go', href: 'javascript:alert(1)' },
    { kind: 'toggle' as const, items: [{ title: 'Q', html: '<p><img src=x onerror="alert(1)"></p>' }] },
    { kind: 'heading' as const, level: 2 as const, text: 'H', href: 'data:text/html,x' },
  ];
  expect(designedPageData(item, blocks, 'xxn').blocks).toEqual([
    { kind: 'text', html: '<p>Hi <span>a</span></p>' },
    { kind: 'button', text: 'Go', href: null },
    { kind: 'toggle', items: [{ title: 'Q', html: '<p><img src="x" /></p>' }] },
    { kind: 'heading', level: 2, text: 'H', href: null },
  ]);
});
