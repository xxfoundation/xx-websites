import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { arg } from './cli.ts';
import { externalDomains, findBadDestinations, findBrokenInternal, findForeignAssets } from './lib.ts';

const dist = resolve(arg('--dist') ?? 'dist');
const broken = findBrokenInternal(dist);
const bad = findBadDestinations(dist);
const foreign = findForeignAssets(dist);
const out = join(dirname(dist), '.check');
mkdirSync(out, { recursive: true });
const domains = externalDomains(dist);
writeFileSync(join(out, 'external-domains.txt'), domains.join('\n') + '\n');
console.log(`${dist}: ${broken.length} broken internal, ${bad.length} dangerous, ${foreign.length} third-party loads; ${domains.length} external domains → ${join(out, 'external-domains.txt')}`);
for (const f of broken) console.log(`  BROKEN ${f.file}: ${f.href}`);
for (const f of bad) console.log(`  DANGEROUS ${f.file}: ${f.href}`);
for (const f of foreign) console.log(`  THIRD-PARTY ${f.file}: ${f.href}`);
process.exitCode = broken.length || bad.length || foreign.length ? 1 : 0;
