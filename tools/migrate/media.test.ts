import { collectUploadRefs, isAllowedMedia, originalOf, resolveCase, resolveRef, svgIsSafe, uploadUrl, zipIsSafe } from './media.ts';

test('originalOf strips WordPress size suffixes', () => {
  expect(originalOf('2021/10/horizontal-line-detail-bg@3x-1030x135.png')).toBe('2021/10/horizontal-line-detail-bg@3x.png');
  expect(originalOf('2024/02/photo-scaled.jpg')).toBe('2024/02/photo.jpg');
  expect(originalOf('2021/12/cmix-whitepaper.pdf')).toBe('2021/12/cmix-whitepaper.pdf');
});

test('only safe media types and relative paths are allowed', () => {
  expect(isAllowedMedia('2021/12/cmix-whitepaper.pdf')).toBe(true);
  expect(isAllowedMedia('2021/12/a.SVG')).toBe(true);
  expect(isAllowedMedia('../wp-config.php')).toBe(false);
  expect(isAllowedMedia('2021/12/x.php')).toBe(false);
  expect(isAllowedMedia('/etc/passwd.png')).toBe(false);
});

test('scripted SVGs are refused', () => {
  expect(svgIsSafe('<svg><path d="M0"/></svg>')).toBe(true);
  expect(svgIsSafe('<svg onload="x()"></svg>')).toBe(false);
  expect(svgIsSafe('<svg><script>alert(1)</script></svg>')).toBe(false);
  expect(svgIsSafe('<svg><a href="javascript:x()">a</a></svg>')).toBe(false);
  expect(svgIsSafe('<svg><use href="https://evil.example/s.svg#x"/></svg>')).toBe(false);
  expect(svgIsSafe('<svg><use href="#x"/></svg>')).toBe(true);
});

test('case mismatches resolve against the archive listing', () => {
  expect(resolveCase('2021/12/cMix-1.jpg', ['2021/12/cmix-1.jpg'])).toBe('2021/12/cmix-1.jpg');
  expect(resolveCase('2021/12/a.jpg', ['2021/12/a.jpg', '2021/12/A.jpg'])).toBe('2021/12/a.jpg');
  expect(resolveCase('2021/12/none.jpg', ['2021/12/a.jpg'])).toBeNull();
});

test('a reference resolves to the exact file, else its original', () => {
  const listing = ['2021/10/bg@3x.png', '2021/10/bg@3x-300x40.png', '2021/12/cmix-1.jpg'];
  expect(resolveRef('2021/10/bg@3x-300x40.png', listing)).toBe('2021/10/bg@3x-300x40.png');
  expect(resolveRef('2021/10/bg@3x-1030x135.png', listing)).toBe('2021/10/bg@3x.png');
  expect(resolveRef('2021/12/cMix-1.jpg', listing)).toBe('2021/12/cmix-1.jpg');
  expect(resolveRef('2021/12/gone.png', listing)).toBeNull();
});

test('upload URLs are encoded; references are decoded', () => {
  expect(uploadUrl('2021/10/My File@3x.png')).toBe('/wp-content/uploads/2021/10/My%20File@3x.png');
  expect([...collectUploadRefs('<img src="/wp-content/uploads/2021/10/My%20File@3x.png"> [pdf](/wp-content/uploads/2021/12/a.pdf) "/wp-content/uploads/2021/12/b.png?x=1"')]).toEqual([
    '2021/10/My File@3x.png', '2021/12/a.pdf', '2021/12/b.png',
  ]);
});

test('ZIP downloads are allowed only when they hold documents and images', () => {
  expect(isAllowedMedia('2022/11/xx-network_media-kit.zip')).toBe(true);
  expect(zipIsSafe(['kit/', 'kit/logo.svg', 'kit/Guide.pdf', 'kit/logo.ai', 'kit/.DS_Store', '__MACOSX/kit/._logo.svg'])).toBe(true);
  expect(zipIsSafe(['kit/run.exe'])).toBe(false);
  expect(zipIsSafe(['kit/../../evil.png'])).toBe(false);
  expect(zipIsSafe(['kit/page.html'])).toBe(false);
});
