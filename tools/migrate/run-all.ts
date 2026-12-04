/**
 * The whole migration, in order, for both sites. Each step is a command that can also run alone.
 * Prerequisite: node tools/migrate/cache.ts --site xxn / --site xxf (reads the backups once).
 */
import { spawnSync } from 'node:child_process';

const steps: string[][] = [];
for (const site of ['xxn', 'xxf']) {
  steps.push(['inventory.ts', '--site', site]);
  steps.push(site === 'xxn'
    ? ['dump-pages.ts', '--site', site, '--override', '/whitepapers/=sites/xx-network/migrate/wayback/whitepapers.html']
    : ['dump-pages.ts', '--site', site]);
  steps.push(['posts.ts', '--site', site]);
}
steps.push(['page-list.ts']);
steps.push(['menus.ts', '--site', 'xxn', '--header', 'menu-2025', '--footer', 'Foot Menu,Foot Menu 4', '--footer-template', '14740']);
steps.push(['menus.ts', '--site', 'xxf', '--header', 'Main Menu-1.4', '--footer', '', '--footer-template', '26171']);
// Relinking checks links to the other site against its files and forwards, so both sites' media and redirects
// come first (otherwise a link to the other site's new forward looks dead and is dropped).
for (const site of ['xxn', 'xxf']) steps.push(['media.ts', '--site', site]);
for (const site of ['xxn', 'xxf']) steps.push(['redirects.ts', '--site', site]);
for (const site of ['xxn', 'xxf']) {
  steps.push(['relink.ts', '--site', site]);
  steps.push(['text-pages.ts', '--site', site]);
  steps.push(['designed-pages.ts', '--site', site]);
}
for (const [script, ...args] of steps) {
  const r = spawnSync('node', [`tools/migrate/${script}`, ...args], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  console.log(`→ ${script} ${args.join(' ')}\n${r.stdout.split('\n').filter((l) => !/^\s{2}\//.test(l)).join('\n').trim()}`);
  if (r.status !== 0) {
    console.error(`stopped: ${script} exited ${r.status}`);
    process.exit(1);
  }
}
