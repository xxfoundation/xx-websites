import { buildRedirects, normalizePath, droppedLanguageForwards, fileCopies, languageForwards, mergeStage1, oldSlugAliases, postAliases, publicPath, stage1LanguageForwards } from './redirects.ts';

const r = (from: string, to: string) => ({ url: from, action_data: to, status: 'enabled', regex: '0', last_count: '10', last_access: '2025-06-01 00:00:00' });

test('chains collapse and overrides win', () => {
  expect(buildRedirects([r('/in-the-news/', '/latest/'), r('/latest/', '/check-back/')], [{ from: '/latest/', to: '/blog/' }], new Set(['/blog/']), 'xxn')).toEqual([
    { from: '/in-the-news/', to: '/blog/' },
    { from: '/latest/', to: '/blog/' },
  ]);
});

test('rules to dangerous or dead destinations are dropped', () => {
  expect(buildRedirects([r('/betanetportal/', 'https://sale.xx-coin.io/')], [], new Set(), 'xxn')).toEqual([]);
});

test('rules whose source is now a real page are dropped', () => {
  expect(buildRedirects([r('/nodes/', '/x/')], [], new Set(['/nodes/']), 'xxn')).toEqual([]);
});

test('regex rules, unused rules and rules not used in 2025 are not carried', () => {
  expect(buildRedirects([{ ...r('^/archive/(.+)$', '/blog/$1'), regex: '1' }], [], new Set(), 'xxn')).toEqual([]);
  expect(buildRedirects([{ ...r('/old/', '/'), last_count: '0' }], [], new Set(), 'xxn')).toEqual([]);
  expect(buildRedirects([{ ...r('/old/', '/'), last_access: '2024-12-31 23:59:59' }], [], new Set(), 'xxn')).toEqual([]);
  expect(buildRedirects([{ ...r('/old/', '/'), status: 'disabled' }], [], new Set(), 'xxn')).toEqual([]);
});

test('sources and targets are normalized; file-like sources keep their form', () => {
  const targets = new Set(['/', '/xx-network-sells-9-point-7-million-in-xx-coins/', '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf']);
  expect(buildRedirects([r('/coin', '/'), r('/initial-sale/', 'xx-network-sells-9-point-7-million-in-xx-coins'), r('/xx-whitepaper-v1.3.pdf', '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf')], [], targets, 'xxn')).toEqual([
    { from: '/coin/', to: '/' },
    { from: '/initial-sale/', to: '/xx-network-sells-9-point-7-million-in-xx-coins/' },
    { from: '/xx-whitepaper-v1.3.pdf', to: '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' },
  ]);
});

test('stage 1 forwards every language prefix to the English page', () => {
  expect(languageForwards(['/', '/nodes/'])).toContainEqual({ from: '/de/nodes/', to: '/nodes/', note: 'stage1-lang' });
  expect(languageForwards(['/'])).toHaveLength(9);
});

test("a dropped page's language addresses follow its forward", () => {
  const built = [{ from: '/the-xx-coin/', to: '/xx-coin/' }, { from: '/mission/', to: 'https://xx.network/mission/' }, { from: '/coin/', to: '/' }];
  const out = droppedLanguageForwards(built, ['/the-xx-coin/', '/mission/', '/latest/']);
  expect(out).toContainEqual({ from: '/de/the-xx-coin/', to: '/xx-coin/', note: 'stage1-lang' });
  expect(out).toContainEqual({ from: '/zh/mission/', to: 'https://xx.network/mission/', note: 'stage1-lang' });
  // Only dropped pages that forward somewhere; other rules keep their own addresses.
  expect(out).toHaveLength(18);
  expect(out.some((r) => r.from.endsWith('/coin/') || r.from.endsWith('/latest/'))).toBe(false);
});

test('redirects that land on nothing are dropped', () => {
  expect(buildRedirects([r('/archive/old-post/', '/blog/old-post/')], [], new Set(['/']), 'xxn')).toEqual([]);
});

test('chains resolve through enabled rules even when those were not used in 2025', () => {
  const rules = [r('/xx-consensus/', '/blockchain/'), { ...r('/blockchain/', '/quantum-resistant-decentralized-blockchain/'), last_access: '2023-01-01 00:00:00' }];
  expect(buildRedirects(rules, [], new Set(['/quantum-resistant-decentralized-blockchain/']), 'xxn')).toEqual([
    { from: '/xx-consensus/', to: '/quantum-resistant-decentralized-blockchain/' },
  ]);
});

test('a language version of a current page is a valid target', () => {
  expect(buildRedirects([r('/de/coin/', '/de/')], [], new Set(['/']), 'xxn')).toEqual([{ from: '/de/coin/', to: '/de/' }]);
});

test('external targets are kept', () => {
  expect(buildRedirects([r('/cryptowaley24', 'https://forum.xx.network/c/grants/30')], [], new Set(), 'xxn')).toEqual([
    { from: '/cryptowaley24/', to: 'https://forum.xx.network/c/grants/30' },
  ]);
});

test('current posts keep their old /archive/ and /blog/ addresses', () => {
  expect(postAliases('xxn', ['/blog/crowdswap-x/'])).toEqual([{ from: '/archive/crowdswap-x/', to: '/blog/crowdswap-x/', note: 'old post address' }]);
  expect(postAliases('xxf', ['/xx-grants-program-reboot/'])).toEqual([
    { from: '/blog/xx-grants-program-reboot/', to: '/xx-grants-program-reboot/', note: 'old post address' },
    { from: '/archive/xx-grants-program-reboot/', to: '/xx-grants-program-reboot/', note: 'old post address' },
  ]);
});

test('file-like old addresses pointing at local documents are served as copies', () => {
  expect(fileCopies([
    { from: '/xx-whitepaper-v1.3.pdf', to: '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' },
    { from: '/xxcMixwhitepaper.pdf/', to: '/wp-content/uploads/2021/10/xxcMixwhitepaper.pdf' },
    { from: '/coin/', to: '/' },
    { from: '/old.pdf', to: 'https://example.org/x.pdf' },
  ])).toEqual([{ from: '/xx-whitepaper-v1.3.pdf', to: '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' }]);
});

test('stage 1: specific rules win over language forwards, and land in one hop', () => {
  const built = [{ from: '/de/developers/', to: '/de/developers-mixnet/' }, { from: '/coin/', to: '/' }];
  const lang = languageForwards(['/', '/developers/', '/developers-mixnet/']);
  const merged = mergeStage1(built, lang);
  expect(merged.redirects).toEqual([{ from: '/de/developers/', to: '/developers-mixnet/' }, { from: '/coin/', to: '/' }]);
  expect(merged.lang.some((r) => r.from === '/de/developers/')).toBe(false);
  expect(merged.lang).toContainEqual({ from: '/de/developers-mixnet/', to: '/developers-mixnet/', note: 'stage1-lang' });
});

test('a forward can land on a section of a page', () => {
  const out = buildRedirects([r('/community/', '/welcome/')], [{ from: '/welcome/', to: '/#join-xx' }], new Set(['/']), 'xxn');
  expect(out).toEqual([{ from: '/community/', to: '/#join-xx' }, { from: '/welcome/', to: '/#join-xx' }]);
  // From the other site it stays a full address.
  expect(buildRedirects([], [{ from: '/mission/', to: 'https://xx.network/#our-mission' }], new Set(), 'xxf')).toEqual([{ from: '/mission/', to: 'https://xx.network/#our-mission' }]);
});

test('stage 1 language forwards cover pages, posts and dropped pages', () => {
  const lang = stage1LanguageForwards(['/', '/nodes/'], ['/blog/the-xx-coin-what-is-it/'], [{ from: '/welcome/', to: '/#join-xx' }], ['/welcome/']);
  expect(lang).toContainEqual({ from: '/de/blog/the-xx-coin-what-is-it/', to: '/blog/the-xx-coin-what-is-it/', note: 'stage1-lang' });
  expect(lang).toContainEqual({ from: '/zh/nodes/', to: '/nodes/', note: 'stage1-lang' });
  expect(lang).toContainEqual({ from: '/ko/welcome/', to: '/#join-xx', note: 'stage1-lang' });
  expect(lang).toHaveLength(4 * 9);
});

test("a post's earlier slugs (WordPress _wp_old_slug) forward to it; trashed slugs and posts not built are skipped", () => {
  const posts = [{ id: 1566, path: '/2022-xx-grants-program/' }, { id: 7, path: '/blog/crowdswap/' }];
  const rows = [
    { post_id: '1566', meta_key: '_wp_old_slug', meta_value: 'xx-grants' },
    { post_id: '1566', meta_key: '_wp_old_slug', meta_value: 'xx-grants__trashed' },
    { post_id: '7', meta_key: '_wp_old_slug', meta_value: 'crowdswap-old' },
  ];
  expect(oldSlugAliases('xxf', posts, rows, new Set(['/2022-xx-grants-program/']))).toEqual([
    { from: '/xx-grants/', to: '/2022-xx-grants-program/', note: 'old post address' },
    { from: '/blog/xx-grants/', to: '/2022-xx-grants-program/', note: 'old post address' },
    { from: '/archive/xx-grants/', to: '/2022-xx-grants-program/', note: 'old post address' },
  ]);
  expect(oldSlugAliases('xxn', [{ id: 2, path: '/blog/new/' }], [{ post_id: '2', meta_key: '_wp_old_slug', meta_value: 'old' }], new Set(['/blog/new/']))).toEqual([
    { from: '/blog/old/', to: '/blog/new/', note: 'old post address' },
    { from: '/archive/old/', to: '/blog/new/', note: 'old post address' },
  ]);
});

test('an old file address from the backups cannot reach outside the public folder', () => {
  expect(publicPath('/site/public', '/xx-whitepaper-v1.3.pdf')).toBe('/site/public/xx-whitepaper-v1.3.pdf');
  expect(() => publicPath('/site/public', '/../../etc/x.pdf')).toThrow(/outside/);
  expect(() => publicPath('/site/public', '/%2e%2e/%2e%2e/x.pdf')).toThrow(/outside/);
});

test('a used rule that lands on nothing is reported, not dropped silently', () => {
  const dropped: string[] = [];
  buildRedirects([r('/old/', '/gone/')], [], new Set(['/']), 'xxn', (from, to) => dropped.push(`${from} → ${to}`));
  expect(dropped).toEqual(['/old/ → /gone/']);
});

test('an old file address written with a trailing slash is the file it names', () => {
  expect(normalizePath('/xxcMixwhitepaper.pdf/')).toBe('/xxcMixwhitepaper.pdf');
  expect(normalizePath('/whitepapers/')).toBe('/whitepapers/');
  expect(normalizePath('/v2.0/')).toBe('/v2.0/');
  expect(fileCopies([{ from: normalizePath('/xxcMixwhitepaper.pdf/'), to: '/wp-content/uploads/2021/10/xxcMixwhitepaper.pdf' }])).toEqual([
    { from: '/xxcMixwhitepaper.pdf', to: '/wp-content/uploads/2021/10/xxcMixwhitepaper.pdf' },
  ]);
});
