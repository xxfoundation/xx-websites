import type { Block } from './elementor.ts';
import { applyEdits, applySeoEdits, htmlToBlocks } from './edits.ts';
import type { InventoryItem } from './inventory.ts';

const blocks: Block[] = [
  { kind: 'heading', level: 2, text: 'Truly private messaging' },
  { kind: 'text', html: '<p>Introducing xx messenger. Write to <a href="mailto:bugs@xx.network">bugs@xx.network</a>.</p>' },
  { kind: 'image', src: '/wp-content/uploads/2022/01/xx-messenger_logotype.svg', alt: '' },
  { kind: 'button', text: 'Get in Touch', href: 'mailto:contact@xxfoundation.org' },
  { kind: 'toggle', items: [{ title: 'Q', html: '<p>See <a href="https://xxfountation.org">site</a></p>' }] },
];

test('find/replace reaches text, HTML, links and toggles on the matching page', () => {
  const out = applyEdits('/faq/', blocks, [
    { path: '*', find: 'bugs@xx.network', replace: 'support@xx.network', why: 'test' },
    { path: '*', find: 'contact@xxfoundation.org', replace: 'support@xx.network', why: 'test' },
    { path: '/faq/', find: 'https://xxfountation.org', replace: 'https://xxfoundation.org', why: 'typo' },
    { path: '/other/', find: 'Truly', replace: 'NOT APPLIED', why: 'x' },
  ]);
  expect(out[0]).toEqual({ kind: 'heading', level: 2, text: 'Truly private messaging' });
  expect(out[1]).toEqual({ kind: 'text', html: '<p>Introducing xx messenger. Write to <a href="mailto:support@xx.network">support@xx.network</a>.</p>' });
  expect(out[3]).toEqual({ kind: 'button', text: 'Get in Touch', href: 'mailto:support@xx.network' });
  expect(out[4]).toEqual({ kind: 'toggle', items: [{ title: 'Q', html: '<p>See <a href="https://xxfoundation.org">site</a></p>' }] });
});

test('blocks can be removed by what they contain', () => {
  const out = applyEdits('/overview/', blocks, [{ path: '/overview/', remove: 'xx-messenger_logotype', why: 'test' }]);
  expect(out.map((b) => b.kind)).toEqual(['heading', 'text', 'button', 'toggle']);
});

test('a page can be replaced with new content', () => {
  const out = applyEdits('/privacy-policy/', blocks, [{ path: '/privacy-policy/', html: '<h1>Privacy</h1><p>We collect nothing.</p><h2>Email</h2><ul><li>One</li></ul>', why: 'test' }]);
  expect(out).toEqual([
    { kind: 'heading', level: 1, text: 'Privacy' },
    { kind: 'text', html: '<p>We collect nothing.</p>' },
    { kind: 'heading', level: 2, text: 'Email' },
    { kind: 'text', html: '<ul><li>One</li></ul>' },
  ]);
});

test('an edit whose text is not found is an error, so stale edits are noticed', () => {
  expect(() => applyEdits('/faq/', blocks, [{ path: '/faq/', find: 'no such text', replace: 'x', why: 'x' }])).toThrow(/not found/);
});

test('htmlToBlocks keeps consecutive non-heading elements as separate text blocks', () => {
  expect(htmlToBlocks('<p>a</p><p>b</p>')).toEqual([{ kind: 'text', html: '<p>a</p>' }, { kind: 'text', html: '<p>b</p>' }]);
});

test("a heading's level can change (a page's opening subheading becomes a section title when pages merge)", () => {
  const blocks: Block[] = [{ kind: 'heading', level: 3, text: 'Join xx' }, { kind: 'text', html: '<p>Join xx today</p>' }];
  expect(applyEdits('/welcome/', blocks, [{ path: '/welcome/', heading: 'Join xx', level: 2, why: 't' }])).toEqual([
    { kind: 'heading', level: 2, text: 'Join xx' },
    { kind: 'text', html: '<p>Join xx today</p>' },
  ]);
  expect(() => applyEdits('/welcome/', blocks, [{ path: '/welcome/', heading: 'Nope', level: 2, why: 't' }])).toThrow(/Nope/);
});

test('blocks can be inserted after the block that contains a string', () => {
  const blocks: Block[] = [{ kind: 'heading', level: 1, text: 'Get Involved' }, { kind: 'heading', level: 2, text: 'Contact' }];
  const line: Block = { kind: 'text', html: '<p>For all inquiries, please email us.</p>' };
  expect(applyEdits('/contact/', blocks, [{ path: '/contact/', after: '"text":"Get Involved"', insert: [line], why: 't' }])).toEqual([blocks[0], line, blocks[1]]);
  expect(() => applyEdits('/contact/', blocks, [{ path: '/contact/', after: 'Nope', insert: [line], why: 't' }])).toThrow(/Nope/);
});

test('a button that never had a link can be given one', () => {
  const blocks: Block[] = [{ kind: 'button', text: 'Learn More', href: null }, { kind: 'button', text: 'Join', href: '/x/' }];
  expect(applyEdits('/overview/', blocks, [{ path: '/overview/', linkText: 'Learn More', href: 'https://xx.network/x/', why: 't' }])).toEqual([
    { kind: 'button', text: 'Learn More', href: 'https://xx.network/x/' },
    { kind: 'button', text: 'Join', href: '/x/' },
  ]);
  expect(() => applyEdits('/overview/', blocks, [{ path: '/overview/', linkText: 'Nope', href: '/y/', why: 't' }])).toThrow(/Nope/);
});

const item = (path: string, seoTitle: string, seoDescription: string): InventoryItem => ({
  id: 1, type: 'page', slug: 'x', path, title: 'T', date: '2021-01-01 00:00:00', modified: '2021-01-01 00:00:00', seoTitle, seoDescription, inSitemap: true,
});

test("a recorded SEO edit sets a page's search title and description and leaves everything else", () => {
  const items = [item('/', 'Old title | xx network', 'Old description.'), item('/faq/', 'FAQ', 'Questions.')];
  const out = applySeoEdits(items, [
    { path: '/', seo: { title: 'New title | xx network', description: 'New description.' }, why: 't' },
    { path: '/faq/', find: 'Questions', replace: 'NOT APPLIED', why: 'a block edit, not an SEO edit' },
  ]);
  expect(out).toEqual([{ ...items[0], seoTitle: 'New title | xx network', seoDescription: 'New description.' }, items[1]]);
  expect(items[0].seoTitle).toBe('Old title | xx network');
});

test('an SEO edit can set only the description (a post with none of its own)', () => {
  const items = [item('/blog/a/', 'A', '')];
  expect(applySeoEdits(items, [{ path: '/blog/a/', seo: { description: 'Its first two sentences.' }, why: 't' }])).toEqual([
    { ...items[0], seoDescription: 'Its first two sentences.' },
  ]);
});

test('an SEO edit for a page that is not in the inventory is an error, so stale edits are noticed', () => {
  expect(() => applySeoEdits([item('/', 'T', 'D')], [{ path: '/gone/', seo: { title: 'X' }, why: 'stale' }])).toThrow(/\/gone\/.*stale/);
});

test("block edits leave a page alone for an entry that only sets its search title or description", () => {
  expect(applyEdits('/faq/', blocks, [{ path: '/faq/', seo: { title: 'X' }, why: 't' }])).toEqual(blocks);
});
