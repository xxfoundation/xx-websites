import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';
import { pageFile, readPageDump } from './dump-pages.ts';
import type { Block } from './elementor.ts';
import { readInventory, type InventoryItem } from './inventory.ts';
import type { PageListEntry } from './page-list.ts';
import { cleanHtml, rewriteHref } from './links.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

const decode = (s: string) => parse(s).text.trim();

/** Built by templates or authored by hand, so no data file. */
const NOT_GENERATED: Record<string, string[]> = { xxn: ['/blog/', '/search/'], xxf: ['/', '/blog/', '/search/'] };

export interface DesignedPage {
  title: string;
  description: string;
  seoTitle?: string;
  path: string;
  blocks: Block[];
}

/**
 * One last cleaning pass before a designed page is written: its HTML reaches the page through set:html, and edits,
 * merges and relinking all run after the first clean. Same allowlist (cleanHtml), same link rules (rewriteHref).
 */
export function cleanBlock(b: Block, site: SiteId): Block {
  const href = (h: string | null | undefined) => (h ? rewriteHref(h, site) : h ?? null);
  switch (b.kind) {
    case 'text': return { ...b, html: cleanHtml(b.html, site) };
    case 'card': return { ...b, html: cleanHtml(b.html, site), href: href(b.href) };
    case 'toggle': return { ...b, items: b.items.map((i) => ({ ...i, html: cleanHtml(i.html, site) })) };
    case 'button': return { ...b, href: href(b.href) };
    case 'list': return { ...b, items: b.items.map((i) => ({ ...i, href: href(i.href) })) };
    case 'heading': return b.href === undefined ? b : { ...b, href: href(b.href) };
    default: return b;
  }
}

export function designedPageData(item: InventoryItem, blocks: Block[], site: SiteId): DesignedPage {
  const title = decode(item.title);
  const seoTitle = decode(item.seoTitle);
  return {
    title,
    description: decode(item.seoDescription),
    ...(seoTitle && seoTitle !== title ? { seoTitle } : {}),
    path: item.path,
    blocks: blocks.filter((b) => b.kind !== 'unhandled').map((b) => cleanBlock(b, site)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const dir = join(REPO_ROOT, SITES[site].dir);
  const out = join(dir, 'src/content/designed');
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (f.endsWith('.json')) rmSync(join(out, f));
  const list: PageListEntry[] = JSON.parse(readFileSync(join(dir, 'migrate/page-list.json'), 'utf8'));
  const inventory = new Map(readInventory(site).map((i) => [i.path, i]));
  const written: string[] = [];
  for (const e of list.filter((x) => x.class === 'designed' && !NOT_GENERATED[site].includes(x.path))) {
    const item = inventory.get(e.path)!;
    writeFileSync(join(out, `${pageFile(e.path)}.json`), JSON.stringify(designedPageData(item, readPageDump(site, e.path).blocks, site), null, 2) + '\n');
    written.push(e.path);
  }
  console.log(`${site}: ${written.length} designed pages → ${written.join(' ')}`);
}
