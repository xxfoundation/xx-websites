// Adds machine translations to a site's dictionary after checking each one against its English segment.
//   node tools/i18n/merge.ts --site xxn --locale de --file tools/i18n/.work/de-done.json [--replace]
// The file holds [{ key, t }]. Entries for segments this site doesn't have are skipped, and so are segments that already
// have a translation unless --replace is given (corrections). Entries that fail a check go to
// tools/i18n/.work/<site>-<locale>-rejected.json with the reasons.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arg } from '../check/cli.ts';
import { REPO_ROOT, siteArg } from '../migrate/sites.ts';
import { localeOf } from '../../packages/design/src/i18n.ts';
import { siteKeys } from './collect.ts';
import { dictionaryFile, readDictionary, writeDictionary, type Dictionary } from './dictionary.ts';
import glossary from './glossary.json' with { type: 'json' };
import { translationProblems } from './validate.ts';

export { translationProblems };

/** The dictionary with the entries that pass every check; existing ones change only when `replace` is set. */
export function mergeEntries(dict: Dictionary, entries: { key: string; t: string }[], keys: Set<string>, code: string, keep: string[], replace: boolean) {
  const out: Dictionary = { ...dict };
  const rejected: { key: string; t: string; problems: string[] }[] = [];
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  for (const { key, t } of entries) {
    const existing = out[key];
    if (!keys.has(key) || (existing && !replace)) { skipped++; continue; }
    const problems = translationProblems(key, t, code, keep);
    if (problems.length) { rejected.push({ key, t, problems }); continue; }
    if (existing && existing.t === t) { skipped++; continue; }
    out[key] = { t, src: 'machine' };
    if (existing) replaced++;
    else added++;
  }
  return { dict: out, added, replaced, skipped, rejected };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const code = localeOf(arg('--locale') ?? '').code;
  const entries: { key: string; t: string }[] = JSON.parse(readFileSync(arg('--file') ?? '', 'utf8'));
  const file = dictionaryFile(site, code);
  const result = mergeEntries(readDictionary(file), entries, new Set(siteKeys(site).keys()), code, glossary.keep, process.argv.includes('--replace'));
  writeDictionary(file, result.dict);
  mkdirSync(join(REPO_ROOT, 'tools/i18n/.work'), { recursive: true });
  writeFileSync(join(REPO_ROOT, 'tools/i18n/.work', `${site}-${code}-rejected.json`), `${JSON.stringify(result.rejected, null, 2)}\n`);
  console.log(`${site} ${code}: ${result.added} added, ${result.replaced} replaced, ${result.rejected.length} rejected, ${result.skipped} skipped (not on this site, already translated, or unchanged)`);
}
