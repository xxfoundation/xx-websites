import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import type { Row } from './types.ts';

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', b: '\b', Z: '\x1a' };

/**
 * Parse the tuples of a mysqldump VALUES list: `(1,'a\'b',NULL),(2,...)`.
 * Text outside parentheses (commas, semicolons) is ignored.
 */
export function parseRows(valuesText: string): (string | null)[][] {
  const rows: (string | null)[][] = [];
  const s = valuesText;
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '(') { i++; continue; }
    i++;
    const row: (string | null)[] = [];
    let cur: string | null = null;
    while (i < s.length) {
      const c = s[i];
      if (c === "'") {
        i++;
        let buf = '';
        while (i < s.length) {
          const d = s[i];
          if (d === '\\' && i + 1 < s.length) {
            const e = s[i + 1];
            buf += ESCAPES[e] ?? e;
            i += 2;
            continue;
          }
          if (d === "'") { i++; break; }
          buf += d;
          i++;
        }
        cur = buf;
      } else if (c === ',') {
        row.push(cur); cur = null; i++;
      } else if (c === ')') {
        row.push(cur); i++;
        rows.push(row);
        break;
      } else {
        const start = i;
        while (i < s.length && s[i] !== ',' && s[i] !== ')') i++;
        const tok = s.slice(start, i).trim();
        cur = tok === 'NULL' ? null : tok;
      }
    }
  }
  return rows;
}

/** Stream rows of several tables in one pass over the dump. */
export async function* readTables(dumpGz: string, tables: string[]): AsyncGenerator<{ table: string; row: Row }> {
  const wanted = new Set(tables);
  const columns = new Map<string, string[]>();
  let creating: string | null = null;
  let inserting: string | null = null;
  const lines = createInterface({ input: createReadStream(dumpGz).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (creating) {
      if (line.startsWith(')')) { creating = null; continue; }
      const m = /^\s+`([^`]+)`/.exec(line);
      if (m) columns.get(creating)!.push(m[1]);
      continue;
    }
    let values: string | null = null;
    if (line.startsWith('CREATE TABLE `')) {
      const name = line.slice(14, line.indexOf('`', 14));
      if (wanted.has(name)) { creating = name; columns.set(name, []); }
      continue;
    }
    if (line.startsWith('INSERT INTO `')) {
      const name = line.slice(13, line.indexOf('`', 13));
      inserting = wanted.has(name) ? name : null;
      if (inserting) values = line.slice(line.indexOf(' VALUES ') + 8);
    } else if (inserting && line.startsWith('(')) {
      values = line;
    } else if (!line.startsWith('(')) {
      inserting = null;
    }
    if (inserting && values !== null) {
      const cols = columns.get(inserting);
      if (!cols) throw new Error(`INSERT before CREATE TABLE for ${inserting}`);
      for (const vals of parseRows(values)) {
        const row: Row = {};
        cols.forEach((c, k) => { row[c] = vals[k] ?? null; });
        yield { table: inserting, row };
      }
      if (line.trimEnd().endsWith(';')) inserting = null;
    }
  }
}

export async function* readTable(dumpGz: string, table: string): AsyncGenerator<Row> {
  for await (const { row } of readTables(dumpGz, [table])) yield row;
}
