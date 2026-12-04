// Adds machine translations to a site's dictionary after checking each one against its English segment.
//   node tools/i18n/merge.ts --site xxn --locale de --file tools/i18n/.work/de-done.json
// The file holds [{ key, t }]. Entries for segments this site doesn't have are skipped; entries that fail a check go to
// tools/i18n/.work/<site>-<locale>-rejected.json with the reasons.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arg } from '../check/cli.ts';
import { REPO_ROOT, siteArg } from '../migrate/sites.ts';
import { localeOf } from '../../packages/design/src/i18n.ts';
import { siteKeys } from './collect.ts';
import { dictionaryFile, readDictionary, writeDictionary } from './dictionary.ts';
import glossary from './glossary.json' with { type: 'json' };
import { translationProblems } from './validate.ts';

export { translationProblems };

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const code = localeOf(arg('--locale') ?? '').code;
  const entries: { key: string; t: string }[] = JSON.parse(readFileSync(arg('--file') ?? '', 'utf8'));
  const keys = siteKeys(site);
  const file = dictionaryFile(site, code);
  const dict = readDictionary(file);
  const rejected: { key: string; t: string; problems: string[] }[] = [];
  let added = 0;
  let skipped = 0;
  for (const { key, t } of entries) {
    if (!keys.has(key) || dict[key]) { skipped++; continue; }
    const problems = translationProblems(key, t, code, glossary.keep);
    if (problems.length) rejected.push({ key, t, problems });
    else { dict[key] = { t, src: 'machine' }; added++; }
  }
  writeDictionary(file, dict);
  writeFileSync(join(REPO_ROOT, 'tools/i18n/.work', `${site}-${code}-rejected.json`), `${JSON.stringify(rejected, null, 2)}\n`);
  console.log(`${site} ${code}: ${added} added, ${rejected.length} rejected, ${skipped} skipped (not on this site, or already translated)`);
}
