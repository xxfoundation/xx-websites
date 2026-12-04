import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPageDump } from './dump-pages.ts';
import { normText } from '../check/lib.ts';
import type { Block } from './elementor.ts';
import { readInventory } from './inventory.ts';
import type { MenuItem } from './menus.ts';
import { REPO_ROOT, SITES } from './sites.ts';
import type { SiteId } from './types.ts';

export type PageClass = 'designed' | 'text' | 'archive' | 'test' | 'drop';

export interface PageListEntry {
  path: string;
  title: string;
  class: PageClass;
  flags: string[];
  note?: string;
}

/** Built by the blog and search templates rather than from their (empty) WordPress page. */
const TEMPLATE_BUILT = new Set(['/blog/', '/search/']);
const TEST = /(^|\/)(test|scratchpad|splash|hubspot|post-test|master-styling|push-to-live|meta)(\/|-|$)|lottie|subnav|-\d-\d(-\d)?\/$|foundation-homepage-2/;
const ARCHIVE = /applet-instructions|betanet|mainnet-transition|mainnet-commit-wallet|crowdswap|check-back/;

export function classify(p: { path: string; inSitemap: boolean; blocks: number }, ctx: { menuPaths: Set<string> }): PageClass {
  if (TEMPLATE_BUILT.has(p.path)) return 'designed';
  if (TEST.test(p.path)) return 'test';
  if (ARCHIVE.test(p.path)) return 'archive';
  if (p.blocks === 0) return 'test';
  if (p.path === '/' || ctx.menuPaths.has(p.path)) return 'designed';
  if (!p.inSitemap) return 'test';
  return 'text';
}

const WATCHED = new Set(['support@xx.network', 'contact@xxfoundation.org']);
const RULES: [RegExp, string][] = [
  [/xx ?messenger|xxmessenger/i, 'xx Messenger (discontinued)'],
  [/phoenixx/i, 'Phoenixx (discontinued)'],
  [/proxxy/i, 'Proxxy (still offered?)'],
  [/plausible|hubspot|google analytics|mailchimp|cookies?\b/i, 'tracking the new site does not do'],
  [/coming soon/i, 'says “coming soon”'],
];

export function flagsFor(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+/)) {
    const s = raw.trim();
    if (!s) continue;
    for (const [re, label] of RULES) if (re.test(s)) out.push(`${label}: “${s}”`);
    for (const email of s.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []) {
      const e = email.replace(/\.$/, '').toLowerCase();
      if (!WATCHED.has(e)) out.push(`contact address ${e} — still read?: “${s}”`);
    }
  }
  return [...new Set(out)];
}

const blockText = (b: Block): string => {
  switch (b.kind) {
    case 'heading': return b.text;
    case 'text': return normText(b.html);
    case 'button': return b.text;
    case 'list': return b.items.map((i) => i.text).join('. ');
    case 'toggle': return b.items.map((i) => `${i.title}. ${normText(i.html)}`).join(' ');
    case 'card': return `${b.title}. ${normText(b.html)}`;
    default: return '';
  }
};

export interface PageCall {
  path: string;
  class?: PageClass;
  note?: string;
  clearFlags?: boolean;
  flags?: string[];
}

/** Apply recorded decisions on top of the rule-based draft. */
export function applyCalls(entries: PageListEntry[], calls: PageCall[]): PageListEntry[] {
  const byPath = new Map(calls.map((c) => [c.path, c]));
  return entries.map((e) => {
    const c = byPath.get(e.path);
    if (!c) return e;
    return {
      ...e,
      ...(c.class ? { class: c.class } : {}),
      flags: c.clearFlags ? [...(c.flags ?? [])] : [...e.flags, ...(c.flags ?? [])],
      ...(c.note ? { note: c.note } : {}),
    };
  });
}

/** A class (or note) recorded after approval reaches the approved list; its flags are the approval record and stay. */
export function applyClassCalls(entries: PageListEntry[], calls: PageCall[]): PageListEntry[] {
  const byPath = new Map(calls.map((c) => [c.path, c]));
  return entries.map((e) => {
    const c = byPath.get(e.path);
    return c ? { ...e, ...(c.class ? { class: c.class } : {}), ...(c.note ? { note: c.note } : {}) } : e;
  });
}

const menuPaths = (items: MenuItem[]): string[] => items.flatMap((i) => [i.href, ...menuPaths(i.children)]);

export function draft(site: SiteId): (PageListEntry & { words: number; inSitemap: boolean })[] {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const menus = JSON.parse(readFileSync(join(dir, 'src/data/menus.json'), 'utf8')) as { header: MenuItem[]; footer: MenuItem[] };
  const ctx = { menuPaths: new Set(menuPaths([...menus.header, ...menus.footer]).filter((h) => h.startsWith('/'))) };
  return readInventory(site)
    .filter((i) => i.type === 'page')
    .map((i) => {
      const blocks = readPageDump(site, i.path).blocks;
      const text = blocks.map(blockText).join(' ');
      const cls = classify({ path: i.path, inSitemap: i.inSitemap, blocks: blocks.length }, ctx);
      return {
        path: i.path,
        title: i.title,
        class: cls,
        flags: cls === 'designed' || cls === 'text' ? flagsFor(text) : [],
        words: text.split(/\s+/).filter(Boolean).length,
        inSitemap: i.inSitemap,
      };
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const site of ['xxn', 'xxf'] as SiteId[]) {
    const file = join(REPO_ROOT, SITES[site].dir, 'migrate/page-list.json');
    const callsFile = join(REPO_ROOT, SITES[site].dir, 'migrate/page-list-calls.json');
    const calls: PageCall[] = existsSync(callsFile) ? JSON.parse(readFileSync(callsFile, 'utf8')) : [];
    if (existsSync(file) && !process.argv.includes('--force')) {
      const before = readFileSync(file, 'utf8');
      const after = JSON.stringify(applyClassCalls(JSON.parse(before), calls), null, 2) + '\n';
      if (after !== before) writeFileSync(file, after);
      console.log(`${site}: page-list.json is the approved list; recorded classes ${after === before ? 'already applied' : 'applied'} (--force redrafts it)`);
      continue;
    }
    const entries = applyCalls(draft(site).map(({ words: _w, inSitemap: _s, ...e }) => e), calls);
    writeFileSync(file, JSON.stringify(entries, null, 2) + '\n');
    const count = (c: PageClass) => entries.filter((e) => e.class === c).length;
    console.log(`${site}: designed ${count('designed')}, text ${count('text')}, archive ${count('archive')}, test ${count('test')}; flags on ${entries.filter((e) => e.flags.length).length} pages`);
  }
}
