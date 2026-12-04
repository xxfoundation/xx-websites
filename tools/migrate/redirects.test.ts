import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localizedPaths } from './paths.ts';
import { buildRedirects, normalizePath, fileCopies, languageRedirects, localizeTarget, mergeLang, oldSlugAliases, postAliases, publicPath } from './redirects.ts';
import { REPO_ROOT, SITES } from './sites.ts';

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

const own = new Set(['/', '/nodes/', '/xx-coin/', '/blog/', '/developers-mixnet/']);
const sister = { domain: 'xx.network', paths: new Set(['/', '/nodes/', '/developers-mixnet/']) };

test('a target moves to the language only when it is a translated page, here or on the sister site', () => {
  expect(localizeTarget('/#our-mission', 'de', own, sister)).toBe('/de/#our-mission');
  expect(localizeTarget('/blog/', 'ja', own, sister)).toBe('/ja/blog/');
  expect(localizeTarget('https://xx.network/nodes/', 'de', own, sister)).toBe('https://xx.network/de/nodes/');
  expect(localizeTarget('https://xx.network/#our-mission', 'zh', own, sister)).toBe('https://xx.network/zh/#our-mission');
  expect(localizeTarget('https://hub.xx.network/exchanges', 'de', own, sister)).toBe('https://hub.xx.network/exchanges');
  expect(localizeTarget('/wp-content/uploads/a.pdf', 'de', own, sister)).toBe('/wp-content/uploads/a.pdf');
  expect(localizeTarget('/de/developers-mixnet/', 'de', own, sister)).toBe('/de/developers-mixnet/');
});

test("a dropped page's language addresses go to the translation of where it went", () => {
  const built = [{ from: '/the-xx-coin/', to: '/xx-coin/' }, { from: '/mission/', to: '/#our-mission' }, { from: '/get-xx-coins/', to: 'https://hub.xx.network/exchanges' }, { from: '/coin/', to: '/' }];
  const out = languageRedirects(built, ['/the-xx-coin/', '/mission/', '/get-xx-coins/', '/latest/'], own, sister);
  expect(out).toContainEqual({ from: '/de/the-xx-coin/', to: '/de/xx-coin/', note: 'lang' });
  expect(out).toContainEqual({ from: '/de/mission/', to: '/de/#our-mission', note: 'lang' });
  expect(out).toContainEqual({ from: '/zh/get-xx-coins/', to: 'https://hub.xx.network/exchanges', note: 'lang' });
  // Only dropped pages that forward somewhere; other rules keep their own addresses.
  expect(out).toHaveLength(27);
});

test("on xxfoundation.org a page that moved to xx.network goes to xx.network's translation", () => {
  const out = languageRedirects([{ from: '/mission/', to: 'https://xx.network/#our-mission' }, { from: '/nodes/', to: 'https://xx.network/nodes/' }], ['/mission/', '/nodes/'], new Set(['/']), sister);
  expect(out).toContainEqual({ from: '/de/mission/', to: 'https://xx.network/de/#our-mission', note: 'lang' });
  expect(out).toContainEqual({ from: '/de/nodes/', to: 'https://xx.network/de/nodes/', note: 'lang' });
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

test('old rules for language addresses go to the translation, and lose to a translated page', () => {
  const built = [{ from: '/de/developers/', to: '/de/developers-mixnet/' }, { from: '/de/coin/', to: '/' }, { from: '/ja/nodes/', to: '/nodes/' }, { from: '/coin/', to: '/' }];
  const lang = [{ from: '/de/coin/', to: '/de/', note: 'lang' }, { from: '/de/mission/', to: '/de/#our-mission', note: 'lang' }];
  const merged = mergeLang(built, lang, own, sister);
  expect(merged.redirects).toEqual([{ from: '/de/developers/', to: '/de/developers-mixnet/' }, { from: '/de/coin/', to: '/de/' }, { from: '/coin/', to: '/' }]);
  expect(merged.lang).toEqual([{ from: '/de/mission/', to: '/de/#our-mission', note: 'lang' }]);
});

test('a forward can land on a section of a page', () => {
  const out = buildRedirects([r('/community/', '/welcome/')], [{ from: '/welcome/', to: '/#join-xx' }], new Set(['/']), 'xxn');
  expect(out).toEqual([{ from: '/community/', to: '/#join-xx' }, { from: '/welcome/', to: '/#join-xx' }]);
  // From the other site it stays a full address.
  expect(buildRedirects([], [{ from: '/mission/', to: 'https://xx.network/#our-mission' }], new Set(), 'xxf')).toEqual([{ from: '/mission/', to: 'https://xx.network/#our-mission' }]);
});

// The generated lists themselves: no redirect may claim an address that now has a translated page.
const sites = (Object.keys(SITES) as (keyof typeof SITES)[]).filter((s) => existsSync(join(REPO_ROOT, SITES[s].dir, 'redirects-lang.json')));
test.skipIf(!sites.length)('no redirect source is a translated page', () => {
  for (const site of sites) {
    const dir = join(REPO_ROOT, SITES[site].dir);
    const sources = [...JSON.parse(readFileSync(join(dir, 'redirects.json'), 'utf8')), ...JSON.parse(readFileSync(join(dir, 'redirects-lang.json'), 'utf8'))].map((r: { from: string }) => r.from);
    const translated = new Set(localizedPaths(site).flatMap((p) => ['de', 'es', 'ja', 'ko', 'pt', 'ru', 'tr', 'uk', 'zh'].map((c) => `/${c}${p}`)));
    expect(sources.filter((f) => translated.has(f)), site).toEqual([]);
  }
  expect(existsSync(join(REPO_ROOT, SITES.xxn.dir, 'redirects-stage1-lang.json'))).toBe(false);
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
