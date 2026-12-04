import { cleanHtml, rewriteHref } from './links.ts';

test('own-domain and staging-host links become relative', () => {
  expect(rewriteHref('https://xx.network/nodes/', 'xxn')).toBe('/nodes/');
  expect(rewriteHref('https://www.xx.network/nodes/', 'xxn')).toBe('/nodes/');
  expect(rewriteHref('https://pvrjousb.elementor.cloud/nodes/', 'xxn')).toBe('/nodes/');
  expect(rewriteHref('https://xx.network/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf', 'xxn')).toBe('/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf');
});

test('links to the other site stay absolute', () => {
  expect(rewriteHref('https://xxfoundation.org/directory/', 'xxn')).toBe('https://xxfoundation.org/directory/');
});

test('dangerous destinations are dropped', () => {
  expect(rewriteHref('https://phoenixx.io/app', 'xxn')).toBeNull();
  expect(rewriteHref('http://links.xx.network/playstore', 'xxn')).toBeNull();
  expect(rewriteHref('https://play.google.com/store/apps/details?id=io.xxlabs.messenger', 'xxn')).toBeNull();
  expect(rewriteHref('https://apps.apple.com/us/app/xx-messenger/id1593670957', 'xxn')).toBeNull();
  expect(rewriteHref('javascript:alert(1)', 'xxn')).toBeNull();
});

test('mailto and anchors pass through', () => {
  expect(rewriteHref('mailto:support@xx.network', 'xxn')).toBe('mailto:support@xx.network');
  expect(rewriteHref('#team', 'xxn')).toBe('#team');
});

test('cleanHtml strips scripts, handlers, styles and unwraps dropped links', () => {
  expect(cleanHtml('<p onclick="x()" style="color:red">Hi <script>alert(1)</script><a href="https://phoenixx.io">P</a></p>', 'xxn')).toBe('<p>Hi <span>P</span></p>');
});

test('cleanHtml turns YouTube iframes into a marker and drops other iframes', () => {
  expect(cleanHtml('<iframe src="https://www.youtube.com/embed/abc123XYZ_-"></iframe>', 'xxn')).toBe('<div data-youtube="abc123XYZ_-"></div>');
  expect(cleanHtml('<iframe src="https://evil.example/x"></iframe>', 'xxn')).toBe('');
});

test('cleanHtml rewrites link targets inside kept anchors', () => {
  expect(cleanHtml('<a href="https://xx.network/nodes/" target="_blank" rel="noopener">n</a>', 'xxn')).toBe('<a href="/nodes/">n</a>');
});

test('cleanHtml keeps an existing YouTube marker (cleaning twice is safe)', () => {
  expect(cleanHtml('<div data-youtube="abc123XYZ_-"></div>', 'xxn')).toBe('<div data-youtube="abc123XYZ_-"></div>');
  expect(cleanHtml('<div class="x"><p>Kept</p></div>', 'xxn')).toBe('<p>Kept</p>');
});

test('every old hosting address of a site maps to that site', () => {
  expect(rewriteHref('https://xx-fdn.site.strattic.io/wp-content/uploads/a.png', 'xxf')).toBe('/wp-content/uploads/a.png');
  expect(rewriteHref('https://xxfoundation.site.strattic.io/research/', 'xxf')).toBe('/research/');
  expect(rewriteHref('https://xxnetwork.wpengine.com/faq/', 'xxn')).toBe('/faq/');
  expect(rewriteHref('https://dev-xx-network-ca76.site.strattic.io/nodes/', 'xxn')).toBe('/nodes/');
});

test("the other site's old hosts become absolute links to that site; uploads stay local", () => {
  expect(rewriteHref('https://dev-xx-network-ca76.site.strattic.io/nodes/', 'xxf')).toBe('https://xx.network/nodes/');
  expect(rewriteHref('https://xx-fdn.site.strattic.io/directory/', 'xxn')).toBe('https://xxfoundation.org/directory/');
  expect(rewriteHref('https://xx-fdn.site.strattic.io/wp-content/uploads/a.png', 'xxn')).toBe('/wp-content/uploads/a.png');
  expect(rewriteHref('https://xxfoundation.org/wp-content/uploads/b.pdf', 'xxn')).toBe('https://xxfoundation.org/wp-content/uploads/b.pdf');
});

test('mail links to dangerous domains are dropped too', () => {
  expect(rewriteHref('mailto:privacy@xxmessenger.io', 'xxf')).toBeNull();
  expect(rewriteHref('MAILTO:x@links.xx.network?subject=hi', 'xxf')).toBeNull();
  expect(rewriteHref('mailto:contact@xxfoundation.org', 'xxf')).toBe('mailto:contact@xxfoundation.org');
});

test('cleanHtml keeps details/summary disclosures', () => {
  expect(cleanHtml('<details><summary>Q</summary><p>A</p></details>', 'xxn')).toBe('<details><summary>Q</summary><p>A</p></details>');
});

test('domains found lapsed or re-registered on 2026-12-04 are dropped', () => {
  expect(rewriteHref('https://votexx.org/', 'xxf')).toBeNull();
  expect(rewriteHref('https://xxcollective.io/', 'xxn')).toBeNull();
  expect(rewriteHref('https://xxnetwork.wiki/wiki/Main_Page', 'xxn')).toBeNull();
});

test('a path typed with a doubled slash is a local path, not a host', () => {
  expect(rewriteHref('//wp-content/uploads/2022/03/xxBFT-March-2022.pdf', 'xxn')).toBe('/wp-content/uploads/2022/03/xxBFT-March-2022.pdf');
  expect(rewriteHref('//forum.xx.network/', 'xxn')).toBe('https://forum.xx.network/');
});

test('a doubled slash after the domain does not survive into the local path', () => {
  expect(rewriteHref('https://xx.network//wp-content/uploads/2022/03/xxBFT-March-2022.pdf', 'xxn')).toBe('/wp-content/uploads/2022/03/xxBFT-March-2022.pdf');
});

test('empty list items and lists left by the old editor are removed', () => {
  expect(cleanHtml('<p>a</p><ul><li><ul></ul></li></ul><ul><li><ul><li>b</li></ul></li></ul><ol><li> </li></ol>', 'xxn')).toBe('<p>a</p><ul><li><ul><li>b</li></ul></li></ul>');
});

test('only web, mail and phone links survive; hidden schemes are caught', () => {
  for (const bad of ['java\tscript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:x', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd']) {
    expect(rewriteHref(bad, 'xxn')).toBeNull();
  }
  expect(rewriteHref('/a\tb/', 'xxn')).toBe('/ab/');
  expect(rewriteHref('mailto:support@xx.network', 'xxn')).toBe('mailto:support@xx.network');
  expect(rewriteHref('tel:+1555', 'xxn')).toBe('tel:+1555');
  expect(rewriteHref('#top', 'xxn')).toBe('#top');
  expect(rewriteHref('https://example.org/x', 'xxn')).toBe('https://example.org/x');
});

test('bullets holding only a line break or a non-breaking space are empty too', () => {
  expect(cleanHtml('<ul><li><br /></li><li>&nbsp;</li><li>kept</li></ul><ul><li> <br> </li></ul>', 'xxn')).toBe('<ul><li>kept</li></ul>');
});
