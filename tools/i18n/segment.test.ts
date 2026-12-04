import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import he from 'he';
import glossary from './glossary.json' with { type: 'json' };
import { needsTranslation, parseHtml, segmentsOf } from './segment.ts';

const page = (body: string, head = '') =>
  `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;
const keys = (html: string, site = 'xx network') => segmentsOf(parseHtml(html), site).map((s) => s.key);

test('a disclosure summary: the icon is not part of the text', () => {
  expect(keys(page('<details><summary class="a">What is a Mixnet?<svg viewBox="0 0 1 1"><path d="M0"></path></svg></summary><p>An answer.</p></details>')))
    .toEqual(['What is a Mixnet?', 'An answer.']);
});

test('a link tile: the wrapper is entered and its icons left out', () => {
  expect(keys(page('<ul><li><a href="https://discord.gg/x"><svg></svg>Discord<svg></svg></a></li></ul>'))).toEqual(['Discord']);
});

test('a header button and a card link give just their label', () => {
  expect(keys(page('<button type="button"> About XX<svg></svg> </button><div><a class="c" href="/x/"> Learn more<svg></svg></a></div>')))
    .toEqual(['About XX', 'Learn more']);
});

test('a paragraph with bold, a line break and links is one segment', () => {
  expect(keys(page('<p><strong>Stake</strong><br>Staking requires a native <a href="/w/">xx network wallet</a> to <a href="/s/">stake the node</a>.</p>')))
    .toEqual(['<1>Stake</1><2/>Staking requires a native <3>xx network wallet</3> to <4>stake the node</4>.']);
});

test('text directly inside a div is a segment; nested blocks are their own segments', () => {
  expect(keys(page('<div class="prose">Intro text <div><p>Inner.</p></div> tail</div>'))).toEqual(['Intro text', 'Inner.', 'tail']);
});

test('an inline element holding blocks is treated as a block', () => {
  expect(keys(page('<a href="/card/"><h3>Card title</h3><p>Card text.</p></a>'))).toEqual(['Card title', 'Card text.']);
});

test('code, scripts and translate="no" are never segments', () => {
  expect(keys(page('<p>Run <code>npm ci</code> now</p><pre>raw text</pre><script>var a="x"</script><div translate="no">Deutsch</div>')))
    .toEqual(['Run <1/> now']);
});

test('the page title and Open Graph title lose the site name; descriptions and alt text are segments', () => {
  const head = '<title>Nodes | xx network</title><meta name="description" content="All about nodes."><meta property="og:title" content="Nodes | xx network"><meta property="og:description" content="All about nodes."><link rel="alternate" type="application/rss+xml" title="xx network blog" href="/rss.xml">';
  expect(keys(page('<img src="a.png" alt="xx explorer Overview"><img src="b.png" alt=""><iframe title="YouTube video" src="x"></iframe><p aria-label="Main">x</p>', head)))
    .toEqual(['Nodes', 'All about nodes.', 'Nodes', 'All about nodes.', 'xx network blog', 'xx explorer Overview', 'YouTube video', 'Main', 'x']);
});

test('setting a segment keeps the site name, white space and surrounding markup', () => {
  const doc = parseHtml(page('<button> About XX<svg></svg> </button>', '<title>Nodes | xx network</title>'));
  for (const s of segmentsOf(doc, 'xx network')) s.set(s.key === 'Nodes' ? 'Knoten' : 'Über XX');
  expect(doc.toString()).toContain('<title>Knoten | xx network</title>');
  expect(doc.toString()).toContain('<button> Über XX<svg></svg> </button>');
});

test('setting an attribute changes only that attribute, character for character', () => {
  const doc = parseHtml(page('<img src="a.png?x=1&amp;y=2" alt="old" data-k="a\\_b">'));
  segmentsOf(doc, 'xx network')[0]!.set('neu\\_x');
  expect(doc.toString()).toContain('<img src="a.png?x=1&amp;y=2" alt="neu\\_x" data-k="a\\_b">');
});

test('attributes are escaped when set', () => {
  const doc = parseHtml(page('<img src="a.png" alt="A and B">'));
  segmentsOf(doc, 'xx network')[0]!.set('A & "B"');
  expect(doc.toString()).toContain('alt="A &amp; &quot;B&quot;"');
});

test('segments with nothing to translate: product names, numbers, emails, addresses, the copyright line', () => {
  for (const k of ['xx network', 'cMixx', '15,000', 'support@xx.network', '© 2026 xx Foundation', 'https://xx.network/', 'handbook.xx.network', '<1/>'])
    expect(needsTranslation(k, glossary.keep)).toBe(false);
  for (const k of ['xx network blog', 'Learn more', 'Über'])
    expect(needsTranslation(k, glossary.keep)).toBe(true);
});

// Every built page, with every segment set to its own key, keeps all its markup: only white space inside a segment
// and how characters are escaped may change.
const dists = ['sites/xx-network/dist', 'sites/xxfoundation/dist'].filter((d) => existsSync(d));
const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    if (e === 'pagefind' || e === '_astro') return [];
    return statSync(p).isDirectory() ? pages(p) : e.endsWith('.html') ? [p] : [];
  });
const norm = (html: string) => he.decode(html).replace(/=""/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim();

test.skipIf(!dists.length)('built pages survive an identity translation', () => {
  let count = 0;
  for (const dist of dists)
    for (const file of pages(dist)) {
      const src = readFileSync(file, 'utf8');
      const doc = parseHtml(src);
      const site = /<meta property="og:site_name" content="([^"]*)"/.exec(src)?.[1] ?? '';
      for (const s of segmentsOf(doc, site)) s.set(s.key);
      expect(norm(doc.toString()), file).toBe(norm(parseHtml(src).toString()));
      count++;
    }
  expect(count).toBeGreaterThan(30);
});

test('leftover WordPress shortcodes and segments kept as written need no translation', () => {
  expect(needsTranslation('[elementor-template id="21635"]', glossary.keep)).toBe(false);
  expect(needsTranslation('Suite C2-200, 101 N Indian Hills Blvd, Claremont, CA 91711', glossary.keep, glossary.asIs)).toBe(false);
  expect(needsTranslation('Send it to Suite C2-200, 101 N Indian Hills Blvd, Claremont, CA 91711', glossary.keep, glossary.asIs)).toBe(true);
  expect(needsTranslation('xx Collective', glossary.keep)).toBe(false);
});

test("setting an attribute never touches another attribute's value that contains its name", () => {
  const doc = parseHtml(page('<img src="a.png" data-caption="see alt " alt="Map">'));
  segmentsOf(doc, 'xx network').find((s) => s.key === 'Map')!.set('Karte');
  expect(doc.toString()).toContain('<img src="a.png" data-caption="see alt " alt="Karte">');
});
