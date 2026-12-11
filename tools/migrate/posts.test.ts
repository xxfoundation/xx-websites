import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InventoryItem } from './inventory.ts';
import { autop, blocksToHtml, captureDescription, copyNewPosts, editedPostHtml, htmlToMarkdown, postToMarkdown } from './posts.ts';

const item = (over: Partial<InventoryItem>): InventoryItem => ({
  id: 1, type: 'post', slug: 'x', path: '/blog/x/', title: 'T', date: '2024-12-13 05:00:48', modified: '2024-12-14 01:00:00',
  seoTitle: 'T', seoDescription: 'D', inSitemap: true, ...over,
});

test('frontmatter plus Markdown body with rewritten links', () => {
  const md = postToMarkdown(item({}), '<h2>H</h2><p>P <a href="https://xx.network/nodes/">n</a></p>', 'xxn');
  expect(md).toBe(`---\ntitle: "T"\ndate: 2024-12-13T05:00:48Z\nupdated: 2024-12-14T01:00:00Z\ndescription: "D"\noldPath: /blog/x/\n---\n\n## H\n\nP [n](/nodes/)\n`);
});

test('custom SEO title and featured image go into the frontmatter', () => {
  const md = postToMarkdown(item({ seoTitle: 'Custom | xx network' }), '<p>B</p>', 'xxn', '/wp-content/uploads/2024/12/a.png');
  expect(md).toContain('seoTitle: "Custom | xx network"\n');
  expect(md).toContain('image: /wp-content/uploads/2024/12/a.png\n');
});

test('YouTube markers become privacy-enhanced iframes', () => {
  const md = postToMarkdown(item({}), '<p>Watch:</p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>', 'xxn');
  expect(md).toContain('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="YouTube video" loading="lazy" allowfullscreen></iframe>');
});

test('Elementor blocks render to HTML in order', () => {
  expect(
    blocksToHtml([
      { kind: 'heading', level: 2, text: 'A & B' },
      { kind: 'button', text: 'Go', href: '/nodes/' },
      { kind: 'list', items: [{ text: 'one', href: null }, { text: 'two', href: '/two/' }] },
      { kind: 'video', youtubeId: 'dQw4w9WgXcQ' },
    ]),
  ).toBe('<h2>A &amp; B</h2><p><a href="/nodes/">Go</a></p><ul><li>one</li><li><a href="/two/">two</a></li></ul><div data-youtube="dQw4w9WgXcQ"></div>');
});

test("a disclosure's trailing spaces stay inside it (no blank line between two disclosures)", () => {
  const toggle = { kind: 'toggle' as const, items: [{ title: 'One?', html: '<p>Answer. </p>' }, { title: 'Two?', html: '<p>Other.&nbsp; </p>' }] };
  const html = blocksToHtml([toggle], { toggles: 'details' });
  expect(html).toBe('<details><summary>One?</summary><p>Answer.</p></details><details><summary>Two?</summary><p>Other.</p></details>');
  expect(htmlToMarkdown(html, 'xxn')).not.toMatch(/<\/details>[^<]/);
});

test('trailing line breaks inside list items and paragraphs are dropped', () => {
  expect(htmlToMarkdown('<ul><li>a<br><br></li><li>b</li></ul><p>c<br></p>', 'xxn')).toBe('-   a\n-   b\n\nc');
});

test('a captured page description comes from the meta or Open Graph tag', () => {
  expect(captureDescription('<meta name="description" content="Plain &amp; simple">')).toBe('Plain & simple');
  expect(captureDescription('<meta property="og:description" content="From OG" />')).toBe('From OG');
  expect(captureDescription('<p>none</p>')).toBe('');
});

test('line breaks wrapped in a span at the end of a list item are dropped too', () => {
  expect(htmlToMarkdown('<ul><li><span>a</span><span style="font-weight: 400;"><br /><br /></span></li><li>b</li></ul>', 'xxn')).toBe('-   a\n-   b');
});

test('content headings are clamped to h2–h4 (the page title is the h1)', () => {
  expect(blocksToHtml([{ kind: 'heading', level: 1, text: 'A' }, { kind: 'heading', level: 6, text: 'B' }])).toBe('<h2>A</h2><h4>B</h4>');
});

test('a linked heading stays linked on a text page', () => {
  expect(blocksToHtml([{ kind: 'heading', level: 2, text: 'Partners', href: 'https://hub.xx.network/partners' }])).toBe('<h2><a href="https://hub.xx.network/partners">Partners</a></h2>');
});

test('every kind of recorded edit on a post is kept; one that empties the post stops the migration', () => {
  const html = '<p>Write to privacy@xxmessenger.io.</p>';
  const edits = [
    { path: '*', find: 'privacy@xxmessenger.io', replace: 'support@xx.network', why: 't' },
    { path: '/blog/p/', after: 'support@xx.network', insert: [{ kind: 'text' as const, html: '<p>Added.</p>' }], why: 't' },
  ];
  expect(editedPostHtml('/blog/p/', html, edits)).toBe('<p>Write to support@xx.network.</p><p>Added.</p>');
  expect(() => editedPostHtml('/blog/p/', html, [{ path: '/blog/p/', remove: 'Write to', why: 't' }])).toThrow(/whole post/);
});

describe('autop: paragraphs for posts saved in the classic editor (blank lines, no <p>)', () => {
  test('blank lines separate paragraphs', () => {
    expect(autop('One.\n\nTwo.')).toBe('<p>One.</p>\n<p>Two.</p>');
  });

  test('a single line break stays a line break', () => {
    expect(autop('Line one\nline two')).toBe('<p>Line one<br>\nline two</p>');
  });

  test('a block element is never wrapped, even right after a line of text', () => {
    expect(autop('<h2>T</h2>\n\nText')).toBe('<h2>T</h2>\n<p>Text</p>');
    expect(autop('Ready.\n<h2>Next</h2>\nMore.')).toBe('<p>Ready.</p>\n<h2>Next</h2>\n<p>More.</p>');
    expect(autop('<ul>\n<li>a</li>\n<li>b</li>\n</ul>')).toBe('<ul>\n<li>a</li>\n<li>b</li>\n</ul>');
    for (const tag of ['figure', 'div', 'blockquote', 'table']) expect(autop(`<${tag}>x</${tag}>`)).toBe(`<${tag}>x</${tag}>`);
  });

  test('inline markup stays inside its paragraph', () => {
    expect(autop('<span>A <a href="/x/">b</a>.</span>\n\nC')).toBe('<p><span>A <a href="/x/">b</a>.</span></p>\n<p>C</p>');
  });

  test('Windows line endings count as line breaks', () => {
    expect(autop('One.\r\n\r\nTwo.')).toBe('<p>One.</p>\n<p>Two.</p>');
  });

  test('block-editor content and content that already has paragraphs are left alone', () => {
    expect(autop('<!-- wp:paragraph -->\n<p>A</p>\n<!-- /wp:paragraph -->')).toBe('<!-- wp:paragraph -->\n<p>A</p>\n<!-- /wp:paragraph -->');
    expect(autop('<p>A</p>\n\nB')).toBe('<p>A</p>\n\nB');
  });
});

describe('posts written for the new site (sites/<site>/posts/)', () => {
  const withDirs = (run: (from: string, to: string) => void) => {
    const root = mkdtempSync(join(tmpdir(), 'posts-'));
    const from = join(root, 'posts');
    const to = join(root, 'blog');
    mkdirSync(from);
    mkdirSync(to);
    try { run(from, to); } finally { rmSync(root, { recursive: true, force: true }); }
  };

  test('each Markdown file is copied into the blog unchanged, after the migrated posts', () => withDirs((from, to) => {
    writeFileSync(join(from, 'new-post.md'), '---\ntitle: "New"\n---\n\nBody.\n');
    writeFileSync(join(from, 'notes.txt'), 'not a post');
    writeFileSync(join(to, 'old-post.md'), 'migrated');
    expect(copyNewPosts(from, to, ['old-post'])).toEqual(['new-post']);
    expect(readdirSync(to).sort()).toEqual(['new-post.md', 'old-post.md']);
    expect(readFileSync(join(to, 'new-post.md'), 'utf8')).toBe('---\ntitle: "New"\n---\n\nBody.\n');
    expect(readFileSync(join(to, 'old-post.md'), 'utf8')).toBe('migrated');
  }));

  test('a site without a posts folder adds nothing', () => withDirs((from, to) => {
    expect(copyNewPosts(join(from, 'missing'), to, [])).toEqual([]);
    expect(readdirSync(to)).toEqual([]);
  }));

  test('a new post with a migrated post\'s file name stops the migration instead of replacing it', () => withDirs((from, to) => {
    writeFileSync(join(from, 'old-post.md'), 'new');
    writeFileSync(join(to, 'old-post.md'), 'migrated');
    expect(() => copyNewPosts(from, to, ['old-post'])).toThrow(/old-post/);
    expect(readFileSync(join(to, 'old-post.md'), 'utf8')).toBe('migrated');
  }));
});
