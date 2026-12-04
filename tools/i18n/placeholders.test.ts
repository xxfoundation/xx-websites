import { decodeRun, encodeRun, placeholderProblems, PlaceholderError } from './placeholders.ts';
import { parseHtml } from './segment.ts';

const nodesOf = (html: string) => parseHtml(`<p>${html}</p>`).querySelector('p')!.childNodes;

test('inline elements with text become numbered pairs, others self-closing', () => {
  const run = encodeRun(nodesOf('<strong>Stake</strong><br>Staking needs a <a href="/w/">wallet</a>.'))!;
  expect(run.key).toBe('<1>Stake</1><2/>Staking needs a <3>wallet</3>.');
});

test('nested inline elements number in document order', () => {
  expect(encodeRun(nodesOf('See <a href="/x/">the <em>new</em> page<img src="a.png" alt=""></a> now'))!.key)
    .toBe('See <1>the <2>new</2> page<3/></1> now');
});

test('text is decoded and white space collapsed in the key', () => {
  expect(encodeRun(nodesOf('  It&#39;s   A &amp; B\n  now '))!.key).toBe("It's A & B now");
});

test('decoding the key itself rebuilds the same markup', () => {
  const html = '<strong>Stake</strong><br>Staking needs a <a href="/w/?a=1&amp;b=2" class="x">wallet</a> &amp; more.';
  const run = encodeRun(nodesOf(html))!;
  expect(decodeRun(run.key, run.slots)).toBe(html);
});

test('a translation may reorder placeholders; each keeps its own element', () => {
  const run = encodeRun(nodesOf('Go to <a href="/a/">A</a> then <a href="/b/">B</a>.'))!;
  expect(decodeRun('<2>B</2> nach <1>A</1>.', run.slots)).toBe('<a href="/b/">B</a> nach <a href="/a/">A</a>.');
});

test('a translation that loses, invents or crosses a placeholder is refused', () => {
  const run = encodeRun(nodesOf('Go to <a href="/a/">A</a> then <a href="/b/">B</a>.'))!;
  expect(() => decodeRun('Geh zu <1>A</1>.', run.slots)).toThrow(PlaceholderError);
  expect(() => decodeRun('<1>A</1> <2>B</2> <3>C</3>', run.slots)).toThrow(PlaceholderError);
  expect(() => decodeRun('<1>A <2>B</1></2>', run.slots)).toThrow(PlaceholderError);
  expect(placeholderProblems('Go <1>A</1> <2/>', 'Geh <1>A</1>')).toEqual(['missing <2/>']);
  expect(placeholderProblems('Go <1>A</1>', 'Geh <1>A</1>')).toEqual([]);
});

test('text in a translation is escaped', () => {
  const run = encodeRun(nodesOf('A <b>x</b>'))!;
  expect(decodeRun('A & <1>x < y</1>', run.slots)).toBe('A &amp; <b>x &lt; y</b>');
});
