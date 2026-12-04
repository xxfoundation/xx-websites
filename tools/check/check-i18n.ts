// Checks the translated sites.
//   node tools/check/check-i18n.ts --site xxn --coverage   every English segment has a valid translation in every locale
import { LOCALES } from '../../packages/design/src/i18n.ts';
import { siteKeys } from '../i18n/collect.ts';
import { dictionaryFile, readDictionary } from '../i18n/dictionary.ts';
import glossary from '../i18n/glossary.json' with { type: 'json' };
import { coverage } from '../i18n/validate.ts';
import { siteArg } from '../migrate/sites.ts';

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
