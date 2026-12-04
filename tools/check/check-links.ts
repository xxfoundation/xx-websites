import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { arg } from './cli.ts';
import { externalDomains, findBadDestinations, findBrokenInternal, findBrokenSister, findForeignAssets, findMissingAnchors } from './lib.ts';

// node tools/check/check-links.ts --dist sites/xx-network/dist [--sister sites/xxfoundation/dist --sister-domain xxfoundation.org]
const dist = resolve(arg('--dist') ?? 'dist');
const sisterDist = arg('--sister');
const sisterDomain = arg('--sister-domain');
if (Boolean(sisterDist) !== Boolean(sisterDomain)) throw new Error('--sister and --sister-domain go together');
const broken = findBrokenInternal(dist);
const sister = sisterDist && sisterDomain ? findBrokenSister(dist, { domain: sisterDomain, dist: resolve(sisterDist) }) : [];
const anchors = findMissingAnchors(dist);
const bad = findBadDestinations(dist);
const foreign = findForeignAssets(dist);
const out = join(dirname(dist), '.check');
mkdirSync(out, { recursive: true });
const domains = externalDomains(dist);
writeFileSync(join(out, 'external-domains.txt'), domains.join('\n') + '\n');
console.log(
  `${dist}: ${broken.length} broken internal, ${sisterDomain ? `${sister.length} broken to ${sisterDomain}` : 'sister site not checked'}, ` +
    `${anchors.length} missing #sections, ${bad.length} dangerous, ${foreign.length} third-party loads; ` +
    `${domains.length} external domains → ${join(out, 'external-domains.txt')}`,
);
for (const f of broken) console.log(`  BROKEN ${f.file}: ${f.href}`);
for (const f of sister) console.log(`  BROKEN TO SISTER ${f.file}: ${f.href}`);
for (const f of anchors) console.log(`  MISSING SECTION ${f.file}: ${f.href}`);
for (const f of bad) console.log(`  DANGEROUS ${f.file}: ${f.href}`);
for (const f of foreign) console.log(`  THIRD-PARTY ${f.file}: ${f.href}`);
process.exitCode = broken.length || sister.length || anchors.length || bad.length || foreign.length ? 1 : 0;
