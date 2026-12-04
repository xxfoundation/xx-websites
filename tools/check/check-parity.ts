import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPageDump } from '../migrate/dump-pages.ts';
import { currentPaths } from '../migrate/redirects.ts';
import { siteArg } from '../migrate/sites.ts';
import { arg, siteDir } from './cli.ts';
import { parityMisses } from './lib.ts';

const site = siteArg();
const only = arg('--only');
const dir = siteDir(site);
const exceptionsFile = join(dir, 'migrate/parity-exceptions.json');
const exceptions: { path: string; text: string }[] = existsSync(exceptionsFile) ? JSON.parse(readFileSync(exceptionsFile, 'utf8')) : [];
let missTotal = 0;
const paths = only ? [only] : currentPaths(site);
for (const path of paths) {
  const built = join(dir, 'dist', path.replace(/^\//, ''), 'index.html');
  if (!existsSync(built)) {
    console.log(`  ${path}: NOT BUILT`);
    missTotal++;
    continue;
  }
  const misses = parityMisses(readPageDump(site, path).blocks, readFileSync(built, 'utf8'), exceptions.filter((e) => e.path === path));
  if (misses.length) console.log(`  ${path}: ${misses.length} missing:\n${misses.map((m) => `      - ${m.slice(0, 140)}`).join('\n')}`);
  missTotal += misses.length;
}
console.log(`${site}: ${paths.length} pages checked, ${missTotal} misses`);
process.exitCode = missTotal ? 1 : 0;
