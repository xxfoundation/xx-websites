import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CACHED_TABLES, readJsonl } from './cache.ts';

const FILE = join(mkdtempSync(join(tmpdir(), 'jsonl-')), 't.jsonl');
writeFileSync(FILE, '{"a":"1","b":"ü"}\n{"a":"2","b":null}\n{"a":"3","b":"x\\ny"}\n');

test('readJsonl reads every row, multibyte-safe', () => {
  expect(readJsonl(FILE)).toEqual([{ a: '1', b: 'ü' }, { a: '2', b: null }, { a: '3', b: 'x\ny' }]);
});

test('readJsonl keeps only rows passing the filter', () => {
  expect(readJsonl(FILE, (r) => r.a !== '2')).toEqual([{ a: '1', b: 'ü' }, { a: '3', b: 'x\ny' }]);
});

test('the old TranslatePress dictionaries of all nine languages are cached; no settings table with keys is added', () => {
  for (const tp of ['de_de', 'es_es', 'ja', 'ko_kr', 'pt_br', 'ru_ru', 'tr_tr', 'uk', 'zh_cn']) expect(CACHED_TABLES).toContain(`trp_dictionary_en_us_${tp}`);
  expect(CACHED_TABLES.filter((t) => t.startsWith('trp_'))).toHaveLength(9);
});
