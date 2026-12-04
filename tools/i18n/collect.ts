// Collects every English segment of a built site and fills each locale's dictionary from what already exists:
// the old TranslatePress translations (this site's, then the sister site's) and the sister site's dictionary.
// What is left is written to tools/i18n/.work/<site>-<locale>-missing.json for translation.
//   node tools/i18n/collect.ts --site xxn [--prune]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCALES } from '../../packages/design/src/i18n.ts';
import { localizedPaths } from '../migrate/paths.ts';
import { REPO_ROOT, SITES, siteArg } from '../migrate/sites.ts';
import type { SiteId } from '../migrate/types.ts';
import { dictionaryFile, readDictionary, writeDictionary, type Dictionary, type Entry } from './dictionary.ts';
import glossary from './glossary.json' with { type: 'json' };
import { needsTranslation, parseHtml, segmentsOf } from './segment.ts';
import { siteTp } from './trp.ts';

/** Keeps every existing entry; fills each other key from the first source that has it. */
export function fillFrom(keys: string[], dict: Dictionary, sources: Map<string, Entry>[]): { dict: Dictionary; missing: string[]; from: number[] } {
  const out: Dictionary = { ...dict };
  const from = sources.map(() => 0);
  const missing: string[] = [];
  for (const key of keys) {
    if (out[key]) continue;
    const i = sources.findIndex((s) => s.has(key));
    if (i === -1) missing.push(key);
    else { out[key] = sources[i]!.get(key)!; from[i]!++; }
  }
  return { dict: out, missing, from };
}

/** Every English segment that needs translating on the site's localized pages, with the pages it appears on. */
export function siteKeys(site: SiteId): Map<string, string[]> {
  const dist = join(REPO_ROOT, SITES[site].dir, 'dist');
  const keys = new Map<string, string[]>();
  for (const path of localizedPaths(site)) {
    const html = readFileSync(join(dist, path, 'index.html'), 'utf8');
    const siteName = /<meta property="og:site_name" content="([^"]*)"/.exec(html)?.[1] ?? '';
    for (const { key } of segmentsOf(parseHtml(html), siteName)) {
      if (!needsTranslation(key, glossary.keep, glossary.asIs)) continue;
      keys.set(key, [...(keys.get(key) ?? []), path]);
    }
  }
  return keys;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const sister: SiteId = site === 'xxn' ? 'xxf' : 'xxn';
  const prune = process.argv.includes('--prune');
  const keys = siteKeys(site);
  const work = join(REPO_ROOT, 'tools/i18n/.work');
  mkdirSync(work, { recursive: true });
  console.log(`${site}: ${keys.size} segments to translate`);
  console.log('locale  have  +tp-own  +tp-sister  +sister  missing  unused');
  for (const { code } of LOCALES) {
    const file = dictionaryFile(site, code);
    const existing = readDictionary(file);
    const have = [...keys.keys()].filter((k) => existing[k]).length;
    const { dict, missing, from } = fillFrom([...keys.keys()], existing, [siteTp(site, code), siteTp(sister, code), new Map(Object.entries(readDictionary(dictionaryFile(sister, code))))]);
    const unused = Object.keys(dict).filter((k) => !keys.has(k));
    if (prune) for (const k of unused) delete dict[k];
    writeDictionary(file, dict);
    writeFileSync(join(work, `${site}-${code}-missing.json`), `${JSON.stringify(missing.map((key) => ({ key, pages: keys.get(key) })), null, 2)}\n`);
    console.log(`${code.padEnd(6)}  ${String(have).padStart(4)}  ${String(from[0]).padStart(7)}  ${String(from[1]).padStart(10)}  ${String(from[2]).padStart(7)}  ${String(missing.length).padStart(7)}  ${String(unused.length).padStart(6)}${prune && unused.length ? ' (pruned)' : ''}`);
  }
}
