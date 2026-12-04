// Checks the translated sites.
//   node tools/check/check-i18n.ts --site xxn              the built site: every page in every language, lang, canonical,
//                                                         alternates, links that stay in the language, search, no fallback
//   node tools/check/check-i18n.ts --site xxn --coverage   every English segment has a valid translation in every locale
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOCALES } from '../../packages/design/src/i18n.ts';
import { siteKeys } from '../i18n/collect.ts';
import { dictionaryFile, readDictionary } from '../i18n/dictionary.ts';
import glossary from '../i18n/glossary.json' with { type: 'json' };
import { coverage } from '../i18n/validate.ts';
import { indexablePages } from '../i18n/localize.ts';
import { localizedPaths } from '../migrate/paths.ts';
import { REPO_ROOT, SITES, siteArg } from '../migrate/sites.ts';
import { i18nProblems } from './i18n.ts';

const site = siteArg();

if (process.argv.includes('--coverage')) {
  const keys = siteKeys(site);
  let failures = 0;
  for (const { code } of LOCALES) {
    const dict = readDictionary(dictionaryFile(site, code));
    const { missing, invalid } = coverage([...keys.keys()], dict, code, glossary.keep);
    const unused = Object.keys(dict).filter((k) => !keys.has(k)).length;
    console.log(`${site} ${code}: ${keys.size} segments, ${missing.length} missing, ${invalid.length} invalid${unused ? `, ${unused} unused (warning)` : ''}`);
    for (const m of missing.slice(0, 3)) console.log(`  missing: ${m.slice(0, 100)}`);
    for (const i of invalid.slice(0, 3)) console.log(`  invalid: ${i.key.slice(0, 80)} — ${i.problems.join('; ')}`);
    failures += missing.length + invalid.length;
  }
  process.exitCode = failures ? 1 : 0;
}
else {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const dist = join(dir, 'dist');
  const english = indexablePages(dist);
  const expected = localizedPaths(site);
  const problems = i18nProblems(dist, SITES[site].domain, english);
  for (const p of expected.filter((p) => !english.includes(p))) problems.push(`${p}: expected a translated page, but the English page is not in dist`);
  for (const p of english.filter((p) => !expected.includes(p))) problems.push(`${p}: built and translated, but not in the page lists`);
  const missingFile = join(dir, '.check/i18n-missing.txt');
  const fellBack = existsSync(missingFile) ? readFileSync(missingFile, 'utf8').split('\n').filter(Boolean).length : 0;
  if (fellBack) problems.push(`${fellBack} segments fell back to English in the last build (.check/i18n-missing.txt)`);
  console.log(`${site}: ${english.length} pages × ${LOCALES.length} languages; ${problems.length} problems`);
  for (const p of problems.slice(0, 40)) console.log(`  ${p}`);
  process.exitCode = problems.length ? 1 : 0;
}
