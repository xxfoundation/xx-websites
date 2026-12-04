// The committed translations: one file per site and locale, English segment → translation.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import he from 'he';
import { REPO_ROOT, SITES } from '../migrate/sites.ts';
import type { SiteId } from '../migrate/types.ts';

/** Where a translation came from: the old site's TranslatePress (reviewed by a person, or machine-made), or a machine now. */
export type Source = 'trp-human' | 'trp-machine' | 'machine';

export interface Entry {
  t: string;
  src: Source;
}

export type Dictionary = Record<string, Entry>;

/** The form keys are compared in: entities decoded, non-breaking spaces as spaces, white space collapsed. */
export function normalizeKey(s: string): string {
  return he.decode(s).replace(/\s+/g, ' ').trim();
}

export function dictionaryFile(site: SiteId, code: string): string {
  return join(REPO_ROOT, SITES[site].dir, 'i18n', `${code}.json`);
}

export function readDictionary(file: string): Dictionary {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

/** Keys sorted, so a change shows up as a small diff. */
export function writeDictionary(file: string, dict: Dictionary): void {
  mkdirSync(dirname(file), { recursive: true });
  const sorted = Object.fromEntries(Object.keys(dict).sort().map((k) => [k, dict[k]]));
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}
