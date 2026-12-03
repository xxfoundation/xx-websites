import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJsonl } from './cache.ts';

const FILE = join(mkdtempSync(join(tmpdir(), 'jsonl-')), 't.jsonl');
writeFileSync(FILE, '{"a":"1","b":"ü"}\n{"a":"2","b":null}\n{"a":"3","b":"x\\ny"}\n');

test('readJsonl reads every row, multibyte-safe', () => {
  expect(readJsonl(FILE)).toEqual([{ a: '1', b: 'ü' }, { a: '2', b: null }, { a: '3', b: 'x\ny' }]);
});

test('readJsonl keeps only rows passing the filter', () => {
  expect(readJsonl(FILE, (r) => r.a !== '2')).toEqual([{ a: '1', b: 'ü' }, { a: '3', b: 'x\ny' }]);
});
