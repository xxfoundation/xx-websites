import type { Block } from './elementor.ts';
import { relinkBlocks, relinkMarkdown, resolveInternal } from './relink.ts';

const live = new Set(['/xx-grants-program-reboot/', '/new-xx-explorer-released/', '/nodes/']);
const redirects = new Map([['/new-xx-explorer/', '/new-xx-explorer-released/'], ['/blog/xx-grants-program-reboot/', '/xx-grants-program-reboot/']]);
const ctx = { site: 'xxf' as const, live, redirects };

test('internal links resolve through redirects and old post prefixes', () => {
  expect(resolveInternal('/blog/xx-grants-program-reboot/', ctx)).toBe('/xx-grants-program-reboot/');
  expect(resolveInternal('/archive/new-xx-explorer/', ctx)).toBe('/new-xx-explorer-released/');
  expect(resolveInternal('/nodes/#run', ctx)).toBe('/nodes/#run');
  expect(resolveInternal('/unknown/', ctx)).toBeNull();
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

const ctx2 = {
  site: 'xxf' as const,
  live: new Set(['/mission/', '/wp-content/uploads/a.pdf']),
  redirects: new Map([['/contact/', '/contact-xx-network/']]),
  other: { domain: 'xx.network', live: new Set(['/developers/', '/contact-xx-network/']) },
};

test("links to pages that only exist on the other site become absolute links to it", () => {
  expect(resolveInternal('/developers/', ctx2)).toBe('https://xx.network/developers/');
  expect(resolveInternal('/contact/', ctx2)).toBe('https://xx.network/contact-xx-network/');
});

test("a page the other site dropped is linked where its forward lands", () => {
  const ctx3 = {
    ...ctx2,
    other: {
      domain: 'xx.network',
      live: new Set(['/developers-mixnet/', '/cmixx/']),
      redirects: new Map([['/developers/', '/developers-mixnet/'], ['/more-on-mixnets/', '/cmixx/'], ['/get-xx-coins/', 'https://hub.xx.network/']]),
    },
  };
  expect(resolveInternal('/developers/', ctx3)).toBe('https://xx.network/developers-mixnet/');
  expect(resolveInternal('/more-on-mixnets/#history', ctx3)).toBe('https://xx.network/cmixx/#history');
  expect(resolveInternal('/get-xx-coins/', ctx3)).toBe('https://hub.xx.network/');
  expect(resolveInternal('/david-chaum/', ctx3)).toBeNull();
});

test('links that lead nowhere are unlinked; their text stays', () => {
  expect(resolveInternal('/david-chaum/', ctx2)).toBeNull();
  expect(relinkBlocks([
    { kind: 'text', html: '<p>Meet <a href="/david-chaum/">David</a> and read <a href="/wp-content/uploads/a.pdf">this</a>.</p>' },
    { kind: 'button', text: 'Team', href: '/david-chaum/' },
  ], ctx2)).toEqual([
    { kind: 'text', html: '<p>Meet David and read <a href="/wp-content/uploads/a.pdf">this</a>.</p>' },
    { kind: 'button', text: 'Team', href: null },
  ]);
});

test('links to a page that now forwards to a section land on that section', () => {
  const own = { site: 'xxn' as const, live: new Set(['/', '/nodes/']), redirects: new Map([['/welcome/', '/#join-xx']]) };
  expect(resolveInternal('/welcome/', own)).toBe('/#join-xx');
  const fromOther = { ...ctx2, other: { domain: 'xx.network', live: new Set(['/']), redirects: new Map([['/welcome/', '/#join-xx']]) } };
  expect(resolveInternal('/welcome/', fromOther)).toBe('https://xx.network/#join-xx');
});

test('a linked heading is relinked like any other link', () => {
  expect(relinkBlocks([{ kind: 'heading', level: 2, text: 'Team', href: '/david-chaum/' }, { kind: 'heading', level: 2, text: 'News', href: '/new-xx-explorer/' }], { ...ctx2, redirects: new Map([['/new-xx-explorer/', '/mission/']]) })).toEqual([
    { kind: 'heading', level: 2, text: 'Team', href: null },
    { kind: 'heading', level: 2, text: 'News', href: '/mission/' },
  ]);
});

test("a link to this site's own archived page does not borrow the other site's forward for the same address", () => {
  const c = { ...ctx2, ownPages: new Set(['/messenger/']), other: { domain: 'xx.network', live: new Set(['/developers-mixnet/']), redirects: new Map([['/messenger/', '/developers-mixnet/']]) } };
  expect(resolveInternal('/messenger/', c)).toBeNull();
});

test('a relinked address cannot break out of its attribute', () => {
  const c = { ...ctx2, redirects: new Map([['/x/', '/mission/"onmouseover="alert(1)']]), live: new Set(['/mission/"onmouseover="alert(1)']) };
  expect(relinkBlocks([{ kind: 'text', html: '<p><a href="/x/">go</a></p>' }], c)).toEqual([
    { kind: 'text', html: '<p><a href="/mission/&quot;onmouseover=&quot;alert(1)">go</a></p>' },
  ]);
});

test("a full link to the other site is checked against that site: kept, sent where its forward lands, or unlinked", () => {
  const c = {
    site: 'xxn' as const,
    live: new Set(['/']),
    redirects: new Map<string, string>(),
    other: {
      domain: 'xxfoundation.org',
      live: new Set(['/contact/', '/2022-xx-grants-program/', '/wp-content/uploads/a.pdf']),
      redirects: new Map([['/archive/xx-grants/', '/2022-xx-grants-program/'], ['/mission/', 'https://xx.network/#our-mission']]),
    },
  };
  expect(resolveInternal('https://xxfoundation.org/contact/', c)).toBe('https://xxfoundation.org/contact/');
  expect(resolveInternal('https://www.xxfoundation.org/contact/#form', c)).toBe('https://xxfoundation.org/contact/#form');
  expect(resolveInternal('https://xxfoundation.org/archive/xx-grants/', c)).toBe('https://xxfoundation.org/2022-xx-grants-program/');
  expect(resolveInternal('https://xxfoundation.org/mission/', c)).toBe('https://xx.network/#our-mission');
  expect(resolveInternal('https://xxfoundation.org/de/contact/', c)).toBe('https://xxfoundation.org/de/contact/');
  expect(resolveInternal('https://xxfoundation.org/wp-content/uploads/a.pdf', c)).toBe('https://xxfoundation.org/wp-content/uploads/a.pdf');
  expect(resolveInternal('https://xxfoundation.org/directory/', c)).toBeNull();
  expect(resolveInternal('https://example.org/directory/', c)).toBe('https://example.org/directory/');
  expect(relinkBlocks([{ kind: 'text', html: '<p><a href="https://xxfoundation.org/directory/">team</a> and <a href="https://xxfoundation.org/archive/xx-grants/">grants</a></p>' }], c)).toEqual([
    { kind: 'text', html: '<p>team and <a href="https://xxfoundation.org/2022-xx-grants-program/">grants</a></p>' },
  ]);
});

test("an address this site has a page for is never sent to the other site's page of the same name", () => {
  const c = { ...ctx2, ownPages: new Set(['/messenger/']), other: { domain: 'xx.network', live: new Set(['/messenger/']) } };
  expect(resolveInternal('/messenger/', c)).toBeNull();
});

test('full links to the other site are relinked in Markdown posts too', () => {
  const c = { site: 'xxn' as const, live: new Set(['/']), redirects: new Map<string, string>(), other: { domain: 'xxfoundation.org', live: new Set(['/x/']), redirects: new Map([['/old/', '/x/']]) } };
  expect(relinkMarkdown('See [old](https://xxfoundation.org/old/) and [gone](https://xxfoundation.org/gone/).', c)).toBe('See [old](https://xxfoundation.org/x/) and gone.');
});
