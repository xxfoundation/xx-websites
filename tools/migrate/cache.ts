import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCALES } from '../../packages/design/src/i18n.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import { readTables } from './sqldump.ts';
import type { Row, SiteId } from './types.ts';

/** Tables copied out of the dumps. User tables are never read. */
export const CACHED_TABLES = [
  'posts', 'postmeta', 'options', 'terms', 'term_taxonomy', 'term_relationships', 'redirection_items', 'yoast_indexable',
  // The old TranslatePress dictionaries: English text and its translation per language.
  ...LOCALES.map((l) => `trp_dictionary_en_us_${l.tp}`),
];

const FORBIDDEN = new Set(['users', 'usermeta']);

export function assertAllowedTable(table: string): void {
  if (FORBIDDEN.has(table)) throw new Error(`refusing to read the ${table} table: it holds user accounts`);
}

export function cacheDir(site: SiteId): string {
  return join(REPO_ROOT, 'tools/migrate/.cache', site);
}

/**
 * Read a JSONL file line by line from a Buffer. The postmeta cache is larger
 * than the biggest string V8 can hold, so the file is never decoded whole.
 */
export function readJsonl(file: string, filter?: (row: Row) => boolean): Row[] {
  const buf = readFileSync(file);
  const rows: Row[] = [];
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(0x0a, start);
    if (end === -1) end = buf.length;
    if (end > start) {
      const row = JSON.parse(buf.toString('utf8', start, end)) as Row;
      if (!filter || filter(row)) rows.push(row);
    }
    start = end + 1;
  }
  return rows;
}

export function readCache(site: SiteId, table: string, filter?: (row: Row) => boolean): Row[] {
  assertAllowedTable(table);
  const file = join(cacheDir(site), `${table}.jsonl`);
  if (!existsSync(file)) throw new Error(`no cache for ${site}/${table}; run: node tools/migrate/cache.ts --site ${site}`);
  return readJsonl(file, filter);
}

export async function buildCache(site: SiteId): Promise<Record<string, number>> {
  const info = SITES[site];
  CACHED_TABLES.forEach(assertAllowedTable);
  const dir = cacheDir(site);
  mkdirSync(dir, { recursive: true });
  const outs = new Map(CACHED_TABLES.map((t) => [info.prefix + t, createWriteStream(join(dir, `${t}.jsonl`))]));
  const counts: Record<string, number> = Object.fromEntries(CACHED_TABLES.map((t) => [t, 0]));
  for await (const { table, row } of readTables(join(info.backupDir, 'database.sql.gz'), [...outs.keys()])) {
    const short = table.slice(info.prefix.length);
    outs.get(table)!.write(JSON.stringify(row) + '\n');
    counts[short]++;
  }
  await Promise.all([...outs.values()].map((s) => new Promise((r) => s.end(r))));
  return counts;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  console.log(site, await buildCache(site));
}
