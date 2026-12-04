import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findBadDestinations, findBrokenInternal, findBrokenSister, findForeignAssets, findMissingAnchors, parityMisses, refreshTarget, registrableDomain, whoisCreated } from './lib.ts';

const FIX = mkdtempSync(join(tmpdir(), 'dist-'));
const put = (rel: string, html: string) => {
  mkdirSync(dirname(join(FIX, rel)), { recursive: true });
  writeFileSync(join(FIX, rel), html);
};
put('index.html', '<a href="/a/">a</a><a href="/old/">old</a><img src="/img/x%20y.png"><a href="mailto:x@y.z">m</a><a href="#top">t</a>');
put('a/index.html', '<a href="/">home</a><a href="/a/?q=1#h">self</a><script src="/app.js"></script>');
put('old/index.html', '<meta http-equiv="refresh" content="0;url=/a/">');
put('img/x y.png', 'png');
put('app.js', '');
put('bad/index.html', '<a href="https://phoenixx.io/">p</a><a href="/">home</a><script src="https://cdn.example/x.js"></script><iframe src="https://www.youtube-nocookie.com/embed/abc123"></iframe><iframe src="https://evil.example/e"></iframe>');

test('internal links and sources all resolve to files in dist', () => {
  expect(findBrokenInternal(FIX)).toEqual([]);
  put('broken/index.html', '<a href="/nowhere/">x</a>');
  expect(findBrokenInternal(FIX)).toEqual([{ file: 'broken/index.html', href: '/nowhere/' }]);
});

test('links to dangerous destinations are found', () => {
  expect(findBadDestinations(FIX)).toEqual([{ file: 'bad/index.html', href: 'https://phoenixx.io/' }]);
});

test('scripts from other origins and non-YouTube iframes are found', () => {
  expect(findForeignAssets(FIX)).toEqual([
    { file: 'bad/index.html', href: 'https://cdn.example/x.js' },
    { file: 'bad/index.html', href: 'https://evil.example/e' },
  ]);
});

test('meta refresh targets', () => {
  expect(refreshTarget('<meta http-equiv="refresh" content="0;url=/a/">')).toBe('/a/');
  expect(refreshTarget('<meta http-equiv="refresh" content="0; url=https://x.org/b/">')).toBe('https://x.org/b/');
  expect(refreshTarget('<p>no</p>')).toBeNull();
});

test('text parity ignores whitespace and reports missing text', () => {
  expect(parityMisses([{ kind: 'heading', level: 2, text: 'Run a  node' }], '<h2>Run a node</h2>', [])).toEqual([]);
  expect(parityMisses([{ kind: 'text', html: '<p>Gone</p>' }], '<p>Other</p>', [])).toEqual(['Gone']);
  expect(parityMisses([{ kind: 'text', html: '<p>One</p><p>Two &amp; three</p>' }], '<div><p>One</p></div><section><p>Two &amp; three</p></section>', [])).toEqual([]);
  expect(parityMisses([{ kind: 'text', html: '<p>Edited away</p>' }], '<p>x</p>', [{ text: 'Edited away' }])).toEqual([]);
  expect(parityMisses([{ kind: 'button', text: 'Run a node', href: '/nodes/' }, { kind: 'list', items: [{ text: 'Item', href: null }] }], '<a>Run a node</a>', [])).toEqual(['Item']);
});

test('domains for whois lookups', () => {
  expect(registrableDomain('forum.xx.network')).toBe('xx.network');
  expect(registrableDomain('www.bbc.co.uk')).toBe('bbc.co.uk');
  expect(whoisCreated('Domain Name: X\nCreation Date: 2018-09-17T17:16:46Z\n')).toBe('2018-09-17');
  expect(whoisCreated('created:      1997-09-16\nCreation Date: 2019-11-12T20:21:17Z')).toBe('2019-11-12');
  expect(whoisCreated('No match')).toBeNull();
});

test('inline links added by Markdown autolinking do not count as changed text', () => {
  expect(parityMisses([{ kind: 'text', html: '<p>see (https://x.org/a) or mail support@xx.network. Done</p>' }], '<p>see (<a href="https://x.org/a">https://x.org/a</a>) or mail <a href="mailto:support@xx.network">support@xx.network</a>. Done</p>', [])).toEqual([]);
});

test('a difference only in letter case is not a miss', () => {
  expect(parityMisses([{ kind: 'heading', level: 2, text: 'The xx Coin' }], '<h1>The xx coin</h1>', [])).toEqual([]);
});

test('canonical and alternate links are not loads', () => {
  put('meta/index.html', '<link rel="canonical" href="https://xx.network/meta/"><link rel="alternate" href="https://xx.network/rss.xml"><link rel="stylesheet" href="https://cdn.example/s.css">');
  expect(findForeignAssets(FIX).filter((f) => f.file === 'meta/index.html')).toEqual([{ file: 'meta/index.html', href: 'https://cdn.example/s.css' }]);
});

test('links to the sister site are checked against its built pages', () => {
  const SIS = mkdtempSync(join(tmpdir(), 'sister-'));
  mkdirSync(join(SIS, 'contact'), { recursive: true });
  writeFileSync(join(SIS, 'contact', 'index.html'), '<p>c</p>');
  put('sister/index.html', '<a href="https://xxfoundation.org/contact/">ok</a><a href="https://www.xxfoundation.org/archive/gone/">gone</a><a href="https://xxfoundation.org.evil.example/x/">other host</a>');
  expect(findBrokenSister(FIX, { domain: 'xxfoundation.org', dist: SIS })).toEqual([{ file: 'sister/index.html', href: 'https://www.xxfoundation.org/archive/gone/' }]);
});

test('mail links to dangerous domains are found', () => {
  put('mail/index.html', '<a href="mailto:privacy@xxmessenger.io">m</a><a href="mailto:support@xx.network">ok</a>');
  expect(findBadDestinations(FIX).filter((f) => f.file === 'mail/index.html')).toEqual([{ file: 'mail/index.html', href: 'mailto:privacy@xxmessenger.io' }]);
});

test('third-party loads hidden in srcset, poster, preconnect, embeds and CSS are found', () => {
  put('hidden/index.html', '<img src="/a.png" srcset="/a.png 1x, https://cdn.example/b.png 2x"><video poster="https://cdn.example/p.jpg"></video><link rel="preconnect" href="https://fonts.example"><audio src="https://cdn.example/a.mp3"></audio><div style="background:url(https://cdn.example/bg.png)"></div><style>@import url("https://cdn.example/x.css");</style>');
  put('site.css', 'body{background:url(/ok.png)} .x{background:url("https://cdn.example/css.png")}');
  const found = findForeignAssets(FIX).filter((f) => f.file === 'hidden/index.html' || f.file === 'site.css').map((f) => f.href).sort();
  expect(found).toEqual(['https://cdn.example/a.mp3', 'https://cdn.example/b.png', 'https://cdn.example/bg.png', 'https://cdn.example/css.png', 'https://cdn.example/p.jpg', 'https://cdn.example/x.css', 'https://fonts.example'].sort());
});

test('links to a #section that does not exist are found', () => {
  put('anchors/index.html', '<h2 id="join-xx">Join</h2><a href="/anchors/#join-xx">ok</a><a href="#join-xx">ok too</a><a href="/anchors/#missing">bad</a><a href="#">top</a>');
  expect(findMissingAnchors(FIX).filter((f) => f.file === 'anchors/index.html')).toEqual([{ file: 'anchors/index.html', href: '/anchors/#missing' }]);
});
