import glossary from './glossary.json' with { type: 'json' };
import { translationProblems } from './merge.ts';

const check = (key: string, t: string, code = 'de') => translationProblems(key, t, code, glossary.keep);

test('a good German translation passes, digit grouping may differ', () => {
  expect(check('Up to 10,000,000 xx coins for <1>developers</1>.', 'Bis zu 10.000.000 xx coins für <1>Entwickler</1>.')).toEqual([]);
});

test('a lost placeholder is refused', () => {
  expect(check('Read the <1>guide</1><2/> now', 'Lies jetzt den <1>Leitfaden</1>')).toContain('missing <2/>');
});

test('a changed number is refused', () => {
  expect(check('Up to 10,000,000 xx coins', 'Bis zu 1.000.000 xx coins')).toContain('numbers differ');
});

test('a translated product name is refused', () => {
  expect(check('Join the xx network today', 'Tritt heute dem xx Netzwerk bei')).toContain('keeps "xx network"');
});

test('a Japanese translation without Japanese script is refused', () => {
  expect(check('Learn about our nodes', 'Learn about our nodes', 'ja')).toContain('no ja script');
});

test('addresses and emails must survive', () => {
  expect(check('Email support@xx.network for help', 'Schreib an help@xx.network')).toContain('keeps "support@xx.network"');
  expect(check('See https://xx.network/nodes/ for details', 'Details unter https://xx.network/')).toContain('keeps "https://xx.network/nodes/"');
});

test('an empty translation, or one still in English, is refused', () => {
  expect(check('What if I find a bug?', '')).toContain('empty');
  expect(check('What if I find a bug?', 'What if I find a bug?')).toContain('still English');
  expect(check('Discord', 'Discord')).toEqual([]);
});

test('coverage: a segment with no entry is missing; an entry that fails a check is invalid', async () => {
  const { coverage } = await import('./validate.ts');
  const dict = { 'Learn more': { t: 'Mehr erfahren', src: 'trp-human' as const }, 'Join the xx network': { t: 'Tritt dem xx Netzwerk bei', src: 'trp-machine' as const } };
  expect(coverage(['Learn more', 'Join the xx network', 'New text'], dict, 'de', glossary.keep)).toEqual({
    missing: ['New text'],
    invalid: [{ key: 'Join the xx network', problems: ['keeps "xx network"'] }],
  });
});
