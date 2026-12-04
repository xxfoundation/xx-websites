import { fillFrom, optionalSource } from './collect.ts';
import { isBadRow, tpIndex, type TpRow } from './trp.ts';

const row = (original: string, translated: string, status = 1, block_type = 0): TpRow => ({ original, translated, status, block_type });

test('a translation a person reviewed beats a machine one for the same text', () => {
  const idx = tpIndex([row('Learn More', 'Mehr lernen', 1), row('Learn More', 'Mehr erfahren', 2)], 'de');
  expect(idx.get('Learn More')).toEqual({ t: 'Mehr erfahren', src: 'trp-human' });
});

test('among equal rows the most frequent translation wins', () => {
  const idx = tpIndex([row('Nodes', 'Knoten'), row('Nodes', 'Knotenpunkte'), row('Nodes', 'Knotenpunkte')], 'de');
  expect(idx.get('Nodes')).toEqual({ t: 'Knotenpunkte', src: 'trp-machine' });
});

test('rows that were never translated, or still read as English, are not used', () => {
  expect(isBadRow(row('Join the Network', ''), 'de')).toBe(true);
  expect(isBadRow(row('Join the Network', 'Dem xx network beitreten', 0), 'de')).toBe(true);
  expect(isBadRow(row('Join the Network', 'Join the Network'), 'de')).toBe(false);
  expect(isBadRow(row('Run a node today', 'Run a node today'), 'de')).toBe(true);
});

test('rows without the target script are not used for Japanese, Korean, Chinese, Russian and Ukrainian', () => {
  expect(isBadRow(row('Develop on xx network', 'xx network', 2), 'ja')).toBe(true);
  expect(isBadRow(row('Develop on xx network', 'xx networkで開発', 2), 'ja')).toBe(false);
  expect(isBadRow(row('Run your own node', 'Run your own node now'), 'ru')).toBe(true);
  expect(isBadRow(row('Run your own node', 'Запустите свой узел'), 'uk')).toBe(false);
});

test('rows whose numbers changed are not used; digit grouping may differ', () => {
  expect(isBadRow(row('Stake 15,000 xx today', 'Stake heute 15.000 xx'), 'de')).toBe(false);
  expect(isBadRow(row('Stake 15,000 xx today', 'Stake heute 1.500 xx'), 'de')).toBe(true);
});

test('entities in old rows are decoded so they match the page text', () => {
  const idx = tpIndex([row('xx Governance &amp; Rewards', 'xx Governance &amp; Belohnungen')], 'de');
  expect(idx.get('xx Governance & Rewards')).toEqual({ t: 'xx Governance & Belohnungen', src: 'trp-machine' });
});

test('a block row with inline markup matches the same run on a page, with placeholders', () => {
  const idx = tpIndex([row('Explore the<br> xx network', 'Entdecke das<br> xx network', 2, 1)], 'de');
  expect(idx.get('Explore the<1/> xx network')).toEqual({ t: 'Entdecke das<1/> xx network', src: 'trp-human' });
});

test('a block row whose translation lost a tag is not used', () => {
  expect(tpIndex([row('Read <a href="/x/">this</a> now', 'Lies das jetzt', 2, 1)], 'de').size).toBe(0);
});

test('filling a dictionary: existing entries stay, then each source in order; the rest is missing', () => {
  const dict = { Blog: { t: 'Blog', src: 'machine' as const } };
  const own = new Map([['Nodes', { t: 'Knoten', src: 'trp-machine' as const }]]);
  const sister = new Map([['Nodes', { t: 'X', src: 'machine' as const }], ['Search', { t: 'Suche', src: 'machine' as const }]]);
  const { dict: out, missing, from } = fillFrom(['Blog', 'Nodes', 'Search', 'New text'], dict, [own, sister]);
  expect(out).toEqual({ Blog: { t: 'Blog', src: 'machine' }, Nodes: { t: 'Knoten', src: 'trp-machine' }, Search: { t: 'Suche', src: 'machine' } });
  expect(missing).toEqual(['New text']);
  expect(from).toEqual([1, 1]);
});

test('old rows that translate a product name or lose an address are not used', () => {
  expect(tpIndex([row('Contact Us - xx Foundation', 'Kontakt - xx Stiftung')], 'de').size).toBe(0);
  expect(tpIndex([row('Write to support@xx.network today', 'Schreib heute an bugs@xx.network')], 'de').size).toBe(0);
  expect(tpIndex([row('Contact Us - xx Foundation', 'Kontakt - xx Foundation')], 'de').size).toBe(1);
});

test("without the WordPress backups' cache the old translations are simply not used; other errors still stop", () => {
  const missing = () => { throw new Error('no cache for xxn/trp_dictionary_en_us_de_de; run: node tools/migrate/cache.ts --site xxn'); };
  expect(optionalSource(missing).size).toBe(0);
  expect(() => optionalSource(() => { throw new Error('disk full'); })).toThrow('disk full');
  const found = new Map([['Nodes', { t: 'Knoten', src: 'trp-machine' as const }]]);
  expect(optionalSource(() => found)).toBe(found);
});
