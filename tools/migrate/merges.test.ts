import type { Block } from './elementor.ts';
import { applyMerges } from './merges.ts';

const h = (level: 1 | 2 | 3, text: string): Block => ({ kind: 'heading', level, text });
const p = (text: string): Block => ({ kind: 'text', html: `<p>${text}</p>` });
const toggle = (...titles: string[]): Block => ({ kind: 'toggle', items: titles.map((title) => ({ title, html: `<p>${title} answer</p>` })) });

const pages = () => new Map<string, Block[]>([
  ['/', [h(2, 'Home'), p('Intro'), toggle('cMixx Is The Thing.', 'Why is cMixx so fast?'), h(2, 'Partners')]],
  ['/mission/', [h(1, 'Mission'), p('Why')]],
  ['/faq/', [h(2, 'xx FAQ'), toggle('What is xx?', 'What is cMixx?', 'How is xx better?')]],
]);

test("a page's blocks join another page before a given heading", () => {
  const out = applyMerges(pages(), [{ into: '/', from: '/mission/', before: 'Partners', why: 'test' }]);
  expect(out.get('/')).toEqual([h(2, 'Home'), p('Intro'), toggle('cMixx Is The Thing.', 'Why is cMixx so fast?'), h(1, 'Mission'), p('Why'), h(2, 'Partners')]);
  expect(out.get('/mission/')).toEqual([h(1, 'Mission'), p('Why')]); // the source dump stays as it was
});

test('disclosures move to another page, right after a named one; an emptied group goes', () => {
  const out = applyMerges(pages(), [
    { into: '/faq/', from: '/', items: ['cMixx Is The Thing.', 'Why is cMixx so fast?'], after: 'What is cMixx?', why: 'test' },
  ]);
  const faq = out.get('/faq/')![1] as Extract<Block, { kind: 'toggle' }>;
  expect(faq.items.map((i) => i.title)).toEqual(['What is xx?', 'What is cMixx?', 'cMixx Is The Thing.', 'Why is cMixx so fast?', 'How is xx better?']);
  expect(faq.items[2].html).toBe('<p>cMixx Is The Thing. answer</p>');
  expect(out.get('/')).toEqual([h(2, 'Home'), p('Intro'), h(2, 'Partners')]);
});

test('a merge that cannot find its page, heading or disclosure stops the migration', () => {
  expect(() => applyMerges(pages(), [{ into: '/', from: '/nope/', before: 'Partners', why: 'x' }])).toThrow(/nope/);
  expect(() => applyMerges(pages(), [{ into: '/', from: '/mission/', before: 'Nope', why: 'x' }])).toThrow(/Nope/);
  expect(() => applyMerges(pages(), [{ into: '/faq/', from: '/', items: ['Missing?'], after: 'What is cMixx?', why: 'x' }])).toThrow(/Missing/);
  expect(() => applyMerges(pages(), [{ into: '/faq/', from: '/', items: ['Why is cMixx so fast?'], after: 'Nope?', why: 'x' }])).toThrow(/Nope/);
});
