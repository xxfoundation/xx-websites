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
