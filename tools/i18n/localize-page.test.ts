import { localeOf } from '../../packages/design/src/i18n.ts';
import glossary from './glossary.json' with { type: 'json' };
import { localizePage, type LocalizeContext } from './localize-page.ts';

const head = `<title>Nodes | xx network</title><link rel="canonical" href="https://xx.network/nodes/"><meta property="og:site_name" content="xx network"><meta property="og:url" content="https://xx.network/nodes/"><meta property="og:locale" content="en_US">`;
const page = (body: string) => `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;

const ctx = (over: Partial<LocalizeContext> = {}): LocalizeContext => ({
  locale: localeOf('de'),
  domain: 'xx.network',
  siteName: 'xx network',
  own: new Set(['/', '/nodes/', '/blog/']),
  sister: { domain: 'xxfoundation.org', paths: new Set(['/overview/']) },
  dict: {
    Nodes: { t: 'Knoten', src: 'trp-machine' },
    'Run a <1>node</1>.': { t: 'Betreibe einen <1>Knoten</1>.', src: 'machine' },
    'A diagram of a node': { t: 'Ein Diagramm eines Knotens', src: 'machine' },
    'See the diagram <1/> below.': { t: 'Siehe das Diagramm <1/> unten.', src: 'machine' },
  },
  keep: glossary.keep,
  ...over,
});

test('the page becomes German: language, canonical address, Open Graph address and locale', () => {
  const { html } = localizePage(page('<p>x</p>'), '/nodes/', ctx());
  expect(html).toContain('<html lang="de">');
  expect(html).toContain('<link rel="canonical" href="https://xx.network/de/nodes/">');
  expect(html).toContain('<meta property="og:url" content="https://xx.network/de/nodes/">');
  expect(html).toContain('<meta property="og:locale" content="de_DE">');
  expect(html).toContain('<title>Knoten | xx network</title>');
});

test('text is translated with its links kept', () => {
  const { html } = localizePage(page('<p>Run a <a href="/nodes/">node</a>.</p>'), '/', ctx());
  expect(html).toContain('<p>Betreibe einen <a href="/de/nodes/">Knoten</a>.</p>');
});

test('an image inside a translated sentence keeps its translated alt text', () => {
  const { html } = localizePage(page('<p>See the diagram <img src="/d.png" alt="A diagram of a node"> below.</p>'), '/', ctx());
  expect(html).toContain('<p>Siehe das Diagramm <img src="/d.png" alt="Ein Diagramm eines Knotens"> unten.</p>');
});

test('links: own localized pages and sections go to the locale; files, other pages and the language switcher do not', () => {
  const { html } = localizePage(
    page('<a href="/#our-mission">m</a><a href="/blog/?p=2">b</a><a href="https://xx.network/nodes/">n</a><a href="/wp-content/uploads/x.pdf">pdf</a><a href="/archive/old/">old</a><a href="/nodes/" hreflang="en">English</a><a href="mailto:support@xx.network">mail</a>'),
    '/',
    ctx(),
  );
  for (const href of ['/de/#our-mission', '/de/blog/?p=2', 'https://xx.network/de/nodes/', '/wp-content/uploads/x.pdf', '/archive/old/', 'mailto:support@xx.network'])
    expect(html).toContain(`href="${href}"`);
  expect(html).toContain('<a href="/nodes/" hreflang="en">');
});

test('links to the sister site go to its locale only where that page is translated there', () => {
  const { html } = localizePage(page('<a href="https://xxfoundation.org/overview/">o</a><a href="https://xxfoundation.org/archive/x/">a</a>'), '/', ctx());
  expect(html).toContain('href="https://xxfoundation.org/de/overview/"');
  expect(html).toContain('href="https://xxfoundation.org/archive/x/"');
});

test('dates are written the German way', () => {
  const { html } = localizePage(page('<p><time datetime="2026-03-03T07:59:58.000Z">March 3, 2026</time></p>'), '/', ctx());
  expect(html).toContain('<time datetime="2026-03-03T07:59:58.000Z">3. März 2026</time>');
});

test('text with no translation stays English and is reported; product names alone are not', () => {
  const { html, missing } = localizePage(page('<p>Brand new text.</p><p>cMixx</p>'), '/', ctx());
  expect(html).toContain('<p>Brand new text.</p>');
  expect(missing).toEqual(['Brand new text.']);
});

test('a translation whose placeholders do not fit falls back to English and is reported', () => {
  const dict = { Nodes: { t: 'Knoten', src: 'machine' as const }, 'Run a <1>node</1>.': { t: 'Betreibe einen Knoten.', src: 'machine' as const } };
  const { html, missing } = localizePage(page('<p>Run a <a href="/nodes/">node</a>.</p>'), '/', ctx({ dict }));
  expect(html).toContain('<p>Run a <a href="/de/nodes/">node</a>.</p>');
  expect(missing).toEqual(['Run a <1>node</1>.']);
});

test('the language switcher marks the current language', () => {
  const { html } = localizePage(page('<details><summary aria-label="Language"></summary><ul translate="no"><a href="/nodes/" hreflang="en" aria-current="page">English</a><a href="/de/nodes/" hreflang="de">Deutsch</a></ul></details>'), '/nodes/', ctx());
  expect(html).toContain('<a href="/nodes/" hreflang="en">English</a>');
  expect(html).toContain('<a href="/de/nodes/" hreflang="de" aria-current="page">Deutsch</a>');
});

test('in-page anchors, query-only and relative links stay as written', () => {
  const { html } = localizePage(page('<a href="#faq">f</a><a href="#user-content-fn-1">1</a><a href="?page=2">p</a><a href="nodes/">n</a><a href="//cdn.example/x">c</a>'), '/nodes/', ctx());
  for (const href of ['#faq', '#user-content-fn-1', '?page=2', 'nodes/', '//cdn.example/x']) expect(html).toContain(`href="${href}"`);
});

test('a note shown only in translations is revealed, and its link keeps pointing at the English page', () => {
  const note = '<p data-translation-note data-pagefind-ignore hidden class="n">This translation is provided for convenience only. If it differs from the <a href="/terms-of-use/" hreflang="en">English version</a>, the English version governs.</p>';
  const dict = {
    'This translation is provided for convenience only. If it differs from the <1>English version</1>, the English version governs.': { t: 'Diese Übersetzung dient nur der Orientierung. Wenn sie von der <1>englischen Fassung</1> abweicht, gilt die englische Fassung.', src: 'machine' as const },
  };
  const { html } = localizePage(page(note), '/terms-of-use/', ctx({ dict }));
  expect(html).toContain('<p data-translation-note data-pagefind-ignore class="n">Diese Übersetzung dient nur der Orientierung. Wenn sie von der <a href="/terms-of-use/" hreflang="en">englischen Fassung</a> abweicht, gilt die englische Fassung.</p>');
});
