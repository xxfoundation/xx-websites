import type { Block } from './blocks.ts';
import { findFeatures, isLinkOnlyCard, isShortSection, labelHtml, plain, withoutRepeatedVideos } from './layout-rules.ts';

const h = (level: 1 | 2 | 3 | 4, text: string): Block => ({ kind: 'heading', level, text });
const p = (text: string): Block => ({ kind: 'text', html: `<p>${text}</p>` });
const button = (text: string): Block => ({ kind: 'button', text, href: '/x/' });
const list = (text: string): Block => ({ kind: 'list', items: [{ text, href: '/x.pdf' }] });

test('a short line in capitals is a label, kept word for word', () => {
  expect(labelHtml(p('READ THE CONSENSUS WHITEPAPER'))).toBe('READ THE CONSENSUS WHITEPAPER');
  expect(labelHtml(p('READ THE xxMPC WHITEPAPER'))).toBe('READ THE xxMPC WHITEPAPER');
  expect(labelHtml(p('Read the consensus whitepaper'))).toBeUndefined();
  expect(labelHtml(p('FAQ'))).toBeUndefined();
  expect(labelHtml({ kind: 'text', html: '<p>READ <a href="/x/">THIS</a> NOW</p>' })).toBeUndefined();
  expect(labelHtml(h(3, 'READ THE CONSENSUS WHITEPAPER'))).toBeUndefined();
});

test('a card is link-only when it has a link and no text of its own', () => {
  const card = { kind: 'card' as const, title: 'Discord', html: '', href: 'https://discord.xx.network' };
  expect(isLinkOnlyCard(card)).toBe(true);
  expect(isLinkOnlyCard({ ...card, html: '<p> </p>' })).toBe(true);
  expect(isLinkOnlyCard({ ...card, html: '<p>Chat with us</p>' })).toBe(false);
  expect(isLinkOnlyCard({ ...card, href: null })).toBe(false);
  // A card that took a following button as its link ("View on xx hub") keeps that wording on a full card.
  expect(isLinkOnlyCard({ ...card, linkText: 'View on xx hub' })).toBe(false);
});

test('three or more short subheadings with text become columns', () => {
  const blocks = [p('Intro'), h(3, 'One'), p('a'), h(3, 'Two'), p('b'), h(3, 'Three'), p('c'), p('Outro')];
  expect(findFeatures(blocks)).toEqual([
    { kind: 'block', block: blocks[0] },
    { kind: 'features', items: [blocks.slice(1, 3), blocks.slice(3, 5), blocks.slice(5, 8)] },
  ]);
});

test('two subheadings, a long item or a bare heading stop a run of columns', () => {
  const two = [h(3, 'One'), p('a'), h(3, 'Two'), p('b')];
  expect(findFeatures(two).every((x) => x.kind === 'block')).toBe(true);
  const long = [h(3, 'One'), p('a'), h(3, 'Two'), p('x'.repeat(500)), h(3, 'Three'), p('c')];
  expect(findFeatures(long).every((x) => x.kind === 'block')).toBe(true);
  const bare = [h(3, 'One'), p('a'), h(3, 'Two'), h(3, 'Three'), p('c'), h(3, 'Four'), p('d')];
  expect(findFeatures(bare).some((x) => x.kind === 'features')).toBe(false);
});

test("buttons closing only the last column are the section's, and move below the columns", () => {
  const join = button('Join the xx network');
  const blocks = [h(3, 'One'), p('a'), h(3, 'Two'), p('b'), h(3, 'Three'), p('c'), list('Whitepaper'), join];
  const out = findFeatures(blocks);
  expect(out).toHaveLength(2);
  expect(out[0]).toEqual({ kind: 'features', items: [blocks.slice(0, 2), blocks.slice(2, 4), blocks.slice(4, 7)] });
  expect(out[1]).toEqual({ kind: 'block', block: join });
});

test('buttons that close every column stay in their columns', () => {
  const blocks = [h(3, 'One'), p('a'), button('A'), h(3, 'Two'), p('b'), button('B'), h(3, 'Three'), p('c'), button('C')];
  expect(findFeatures(blocks)).toEqual([{ kind: 'features', items: [blocks.slice(0, 3), blocks.slice(3, 6), blocks.slice(6, 9)] }]);
});

test('only short, plain sections keep a side title', () => {
  expect(isShortSection('Need Some Help?', [p('You can connect in real time.'), button('Visit the Technical Forum')])).toBe(true);
  expect(isShortSection('Need Some Help?', [p('x'.repeat(700))])).toBe(false);
  expect(isShortSection('Breakthrough consensus algorithm', [p('a'), h(3, 'Resistant to Attack'), p('b')])).toBe(false);
  expect(isShortSection('The xx network is a quantum-resistant decentralized blockchain that facilitates thousands of transactions', [p('a')])).toBe(false);
});

test('a video placed twice is shown once, at its later place', () => {
  const v1: Block = { kind: 'video', youtubeId: 'VOsa5kTtcIo' };
  const v2: Block = { kind: 'video', youtubeId: 'VOsa5kTtcIo' };
  const other: Block = { kind: 'video', youtubeId: 'other' };
  const blocks = [h(1, 'Mission'), v1, p('a'), other, h(2, 'Our Mission'), v2];
  expect(withoutRepeatedVideos(blocks)).toEqual([blocks[0], blocks[2], other, blocks[4], v2]);
  expect(withoutRepeatedVideos(blocks)[4]).toBe(v2);
});

test('plain text decodes entities, so "&amp;" never shows up literally', () => {
  expect(plain('<p>Nodes &amp; More&nbsp;&#8211; it&#39;s &lt;fast&gt; &quot;now&quot; &#x2014;</p>')).toBe('Nodes & More – it\'s <fast> "now" —');
});
