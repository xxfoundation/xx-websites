import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dictionaryFile, normalizeKey, readDictionary, writeDictionary } from './dictionary.ts';

test('keys are decoded, non-breaking spaces become spaces, white space collapses', () => {
  expect(normalizeKey('  xx Governance &amp; Rewards&nbsp; ')).toBe('xx Governance & Rewards');
  expect(normalizeKey('It&#8217;s\n  here')).toBe('It’s here');
});

test('a dictionary is written with sorted keys and read back; a missing file is empty', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'dict-')), 'de.json');
  expect(readDictionary(file)).toEqual({});
  writeDictionary(file, { 'b': { t: 'B', src: 'machine' }, 'a': { t: 'A', src: 'trp-human' } });
  expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')))).toEqual(['a', 'b']);
  expect(readFileSync(file, 'utf8').endsWith('}\n')).toBe(true);
  expect(readDictionary(file)).toEqual({ a: { t: 'A', src: 'trp-human' }, b: { t: 'B', src: 'machine' } });
});

test('each site keeps one dictionary per locale under its i18n folder', () => {
  expect(dictionaryFile('xxn', 'de')).toMatch(/sites\/xx-network\/i18n\/de\.json$/);
  expect(dictionaryFile('xxf', 'zh')).toMatch(/sites\/xxfoundation\/i18n\/zh\.json$/);
});
