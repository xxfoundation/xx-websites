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

describe('rules that must not force unnatural translations', () => {
  test('a translation may add numbers (a month written as a digit), but never lose one', () => {
    expect(check('Published March 3, 2026', '2026年3月3日に公開', 'ja')).toEqual([]);
    expect(check('Up to 10,000,000 xx coins', 'Bis zu 1.000.000 xx coins')).toContain('numbers differ');
  });

  test('ordinals are words, not numbers to keep', () => {
    expect(check('A 3rd party developer built it', 'Ein Drittanbieter hat es entwickelt')).toEqual([]);
  });

  test('product names alone need no script of the language and may stay as written', () => {
    expect(check('The xx Coin', 'The xx Coin', 'ja')).toEqual([]);
    expect(check('xx coin and the xx network', 'xx coin と xx network', 'ja')).toEqual([]);
  });

  test('brand names are never translated', () => {
    expect(check('Join us on Discord', 'Junte-se a nós no Discórdia', 'pt')).toContain('keeps "Discord"');
    expect(check('Follow us on Telegram', 'Підписуйтесь на нас у Телеграмі', 'uk')).toContain('keeps "Telegram"');
  });
});

describe('mergeEntries', () => {
  const keys = new Set(['Learn more', 'Join the xx network', 'Only on the other site?']);
  test('adds new valid entries, never replaces existing ones unless asked, refuses invalid ones', async () => {
    const { mergeEntries } = await import('./merge.ts');
    const dict = { 'Learn more': { t: 'Mehr lernen', src: 'trp-machine' as const } };
    const entries = [
      { key: 'Learn more', t: 'Mehr erfahren' },
      { key: 'Join the xx network', t: 'Tritt dem xx Netzwerk bei' },
      { key: 'Not on this site', t: 'Nicht hier' },
    ];
    const kept = mergeEntries(dict, entries, keys, 'de', glossary.keep, false);
    expect(kept.dict['Learn more']).toEqual({ t: 'Mehr lernen', src: 'trp-machine' });
    expect(kept).toMatchObject({ added: 0, replaced: 0, skipped: 2 });
    expect(kept.rejected).toEqual([{ key: 'Join the xx network', t: 'Tritt dem xx Netzwerk bei', problems: ['keeps "xx network"'] }]);
    const replaced = mergeEntries(dict, entries, keys, 'de', glossary.keep, true);
    expect(replaced.dict['Learn more']).toEqual({ t: 'Mehr erfahren', src: 'machine' });
    expect(replaced).toMatchObject({ added: 0, replaced: 1, skipped: 1 });
  });
});

test('a name must stay a whole word: a longer word that contains it does not count', () => {
  expect(check('Discord: The best place for all things technical', 'Discordia: el mejor lugar para todo lo técnico', 'es')).toContain('keeps "Discord"');
  expect(check('Discord: The best place for all things technical', 'Discord: el mejor lugar para todo lo técnico', 'es')).toEqual([]);
  expect(check('Build on the xx network today', 'Bugün xx network\'ün üzerine inşa edin', 'tr')).toEqual([]);
  expect(check('Develop on the xx network', 'xx networkで開発する', 'ja')).toEqual([]);
  expect(check('cMixx is the mixnet', 'cMixx ist das Mixnet')).toEqual([]);
  expect(check('xx coin holders can stake', 'Inhaber von xx coins können staken')).toEqual([]);
});

test('a word mixing Latin and Cyrillic letters (a look-alike х in xx) is refused', () => {
  expect(check('Join the xx network', 'Присоединяйтесь к xх network', 'ru')).toContain('mixed scripts in "xх"');
  expect(check('Join the xx network', 'Присоединяйтесь к xx network', 'ru')).toEqual([]);
  expect(check('Run a cMixx server', 'Запустите cMixx-сервер', 'ru')).toEqual([]);
});
