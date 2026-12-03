import { gzipSync } from 'node:zlib';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRows, readTable } from './sqldump.ts';
import { assertAllowedTable } from './cache.ts';

const FIXTURE_GZ = join(mkdtempSync(join(tmpdir(), 'sqldump-')), 'fixture.sql.gz');
writeFileSync(
  FIXTURE_GZ,
  gzipSync(
    [
      '/*M!999999\\- enable the sandbox mode */ ',
      'DROP TABLE IF EXISTS `wp_t`;',
      'CREATE TABLE `wp_t` (',
      '  `id` int NOT NULL,',
      '  `name` text,',
      '  PRIMARY KEY (`id`)',
      ') ENGINE=InnoDB;',
      'INSERT INTO `wp_t` VALUES (1,\'one\'),',
      "(2,'two');",
      'CREATE TABLE `wp_other` (',
      '  `id` int NOT NULL',
      ');',
      'INSERT INTO `wp_other` VALUES (9);',
      '',
    ].join('\n'),
  ),
);

test('parses escapes, NULL, numbers, commas in strings', () => {
  expect(parseRows(`(1,'a\\'b',NULL,'x,y'),(2,'c\\\\d',3.5,'')`)).toEqual([
    ['1', "a'b", null, 'x,y'],
    ['2', 'c\\d', '3.5', ''],
  ]);
});

test('decodes \\n \\r \\t \\0 and \\" inside strings', () => {
  expect(parseRows(`(1,'l1\\nl2\\t\\"q\\"')`)).toEqual([['1', 'l1\nl2\t"q"']]);
});

test('readTable maps columns and joins continuation lines', async () => {
  const rows = [];
  for await (const r of readTable(FIXTURE_GZ, 'wp_t')) rows.push(r);
  expect(rows).toEqual([
    { id: '1', name: 'one' },
    { id: '2', name: 'two' },
  ]);
});

test('cache refuses user tables', () => {
  expect(() => assertAllowedTable('users')).toThrow();
  expect(() => assertAllowedTable('usermeta')).toThrow();
  expect(() => assertAllowedTable('posts')).not.toThrow();
});
