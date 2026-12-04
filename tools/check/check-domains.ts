import { spawnSync } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { arg } from './cli.ts';
import { registrableDomain, whoisCreated } from './lib.ts';

const list = resolve(arg('--list') ?? 'external-domains.txt');
const hosts = readFileSync(list, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const created = new Map<string, string | null>();
const rows: string[] = [];
for (const host of hosts) {
  const resolves = await lookup(host).then(() => true, () => false);
  const domain = registrableDomain(host);
  if (!created.has(domain)) {
    const w = spawnSync('whois', [domain], { encoding: 'utf8', timeout: 30000 });
    created.set(domain, whoisCreated(w.stdout ?? ''));
  }
  const date = created.get(domain);
  const flags = [!resolves && 'does not resolve', !date && 'no creation date found', date && date >= '2025-01-01' && `registered ${date}`].filter(Boolean);
  if (flags.length) rows.push(`- \`${host}\` (${domain}): ${flags.join('; ')}`);
}
const out = join(dirname(list), 'domains-review.md');
writeFileSync(out, `# External domains to review\n\nFrom ${hosts.length} domains linked by the built site. Flagged: registered on or after 2025-01-01, no creation date in whois, or not resolving.\n\n${rows.join('\n') || 'Nothing flagged.'}\n`);
console.log(`${hosts.length} domains checked, ${rows.length} flagged → ${out}`);
