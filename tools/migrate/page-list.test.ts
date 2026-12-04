import { applyCalls, applyClassCalls, classify, flagsFor } from './page-list.ts';

const ctx = { menuPaths: new Set(['/nodes/', '/mission/']) };
const page = (path: string, over: Partial<{ inSitemap: boolean; blocks: number }> = {}) => ({ path, inSitemap: true, blocks: 5, ...over });

test('home, menu targets and template-built pages are designed', () => {
  expect(classify(page('/'), ctx)).toBe('designed');
  expect(classify(page('/nodes/'), ctx)).toBe('designed');
  expect(classify(page('/blog/', { blocks: 0 }), ctx)).toBe('designed');
});

test('old campaign and instruction pages are archive', () => {
  expect(classify(page('/mainnet-transition-program-configuration-and-commitment-applet-instructions/'), ctx)).toBe('archive');
  expect(classify(page('/november-betanet-compensation-applet-instructions/'), ctx)).toBe('archive');
  expect(classify(page('/check-back/'), ctx)).toBe('archive');
});

test('tests, scratch pages, fragments, empty and unlisted pages are test', () => {
  for (const p of ['/post-test-1-0/', '/hubspot/', '/splash/', '/foundation-homepage-2/', '/meta/scratchpad-1-0/', '/resources-subnav-arrow/', '/coin-1-3-2/'])
    expect(classify(page(p), ctx)).toBe('test');
  expect(classify(page('/participants/', { blocks: 0 }), ctx)).toBe('test');
  expect(classify(page('/old-landing/', { inSitemap: false }), ctx)).toBe('test');
});

test('other listed pages are text', () => {
  expect(classify(page('/faq/'), ctx)).toBe('text');
});

test('flags quote the sentence that triggered them', () => {
  expect(flagsFor('Download xx messenger today. It is great.')).toEqual(['xx Messenger (discontinued): “Download xx messenger today.”']);
  expect(flagsFor('We use Plausible Analytics to count visits.')).toEqual(['tracking the new site does not do: “We use Plausible Analytics to count visits.”']);
  expect(flagsFor('Write to press@xx.network for interviews.')).toEqual(['contact address press@xx.network — still read?: “Write to press@xx.network for interviews.”']);
  expect(flagsFor('Write to support@xx.network.')).toEqual([]);
});

test('recorded calls override the draft class, add notes and can clear flags', () => {
  const draft = [
    { path: '/a/', title: 'A', class: 'text' as const, flags: ['x'] },
    { path: '/b/', title: 'B', class: 'designed' as const, flags: [] },
  ];
  expect(applyCalls(draft, [{ path: '/a/', class: 'archive', note: 'old campaign', clearFlags: true }, { path: '/missing/', class: 'drop' }])).toEqual([
    { path: '/a/', title: 'A', class: 'archive', flags: [], note: 'old campaign' },
    { path: '/b/', title: 'B', class: 'designed', flags: [] },
  ]);
});

test("a new class in page-list-calls reaches the approved list without redrafting it (flags kept)", () => {
  const approved = [
    { path: '/a/', title: 'A', class: 'text' as const, flags: ['old flag'] },
    { path: '/b/', title: 'B', class: 'designed' as const, flags: [], note: 'n' },
  ];
  const out = applyClassCalls(approved, [{ path: '/a/', class: 'drop', note: 'forwards to /b/' }, { path: '/zzz/', class: 'drop' }]);
  expect(out).toEqual([
    { path: '/a/', title: 'A', class: 'drop', flags: ['old flag'], note: 'forwards to /b/' },
    { path: '/b/', title: 'B', class: 'designed', flags: [], note: 'n' },
  ]);
});
