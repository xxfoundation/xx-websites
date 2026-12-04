import type { InventoryItem } from './inventory.ts';
import { textPageMarkdown } from './text-pages.ts';

const item = (over: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 1, type: 'page', slug: 'faq', path: '/faq/', title: 'FAQ', date: '', modified: '', seoTitle: 'FAQ', seoDescription: 'Answers.', inSitemap: true, ...over,
});

test('frontmatter, title heading dropped, toggles become disclosures', () => {
  const md = textPageMarkdown(item(), [
    { kind: 'heading', level: 1, text: 'FAQ' },
    { kind: 'heading', level: 2, text: 'General' },
    { kind: 'toggle', items: [{ title: 'What is xx?', html: '<p>A network.</p>' }] },
  ], 'xxn');
  expect(md).toBe('---\ntitle: "FAQ"\ndescription: "Answers."\npath: /faq/\n---\n\n## General\n\n<details><summary>What is xx?</summary><p>A network.</p></details>\n');
});

test('titles are decoded and a custom SEO title is kept', () => {
  const md = textPageMarkdown(item({ title: 'Nodes &amp; Developers', seoTitle: 'Run a node | xx network', path: '/nodes-developers/' }), [{ kind: 'text', html: '<p>x</p>' }], 'xxf');
  expect(md).toContain('title: "Nodes & Developers"\n');
  expect(md).toContain('seoTitle: "Run a node | xx network"\n');
});
