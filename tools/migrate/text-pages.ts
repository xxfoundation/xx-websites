import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';
import { pageFile, readPageDump } from './dump-pages.ts';
import type { Block } from './elementor.ts';
import { readInventory, type InventoryItem } from './inventory.ts';
import type { PageListEntry } from './page-list.ts';
import { blocksToHtml, htmlToMarkdown } from './posts.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

const decode = (s: string) => parse(s).text.trim();

/** A standard page as Markdown: frontmatter, then the old page's content (its own title heading dropped). */
export function textPageMarkdown(item: InventoryItem, blocks: Block[], site: SiteId): string {
  const title = decode(item.title);
  const first = blocks[0];
  const body = first?.kind === 'heading' && first.text.trim().toLowerCase() === title.toLowerCase() ? blocks.slice(1) : blocks;
  const seoTitle = decode(item.seoTitle);
  const fm = [
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(decode(item.seoDescription))}`,
    ...(seoTitle && seoTitle !== title ? [`seoTitle: ${JSON.stringify(seoTitle)}`] : []),
    `path: ${item.path}`,
  ];
  return `---\n${fm.join('\n')}\n---\n\n${htmlToMarkdown(blocksToHtml(body, { toggles: 'details' }), site)}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const dir = join(REPO_ROOT, SITES[site].dir);
  const out = join(dir, 'src/content/pages');
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (f.endsWith('.md')) rmSync(join(out, f));
  const list: PageListEntry[] = JSON.parse(readFileSync(join(dir, 'migrate/page-list.json'), 'utf8'));
  const inventory = new Map(readInventory(site).map((i) => [i.path, i]));
  const written: string[] = [];
  for (const e of list.filter((x) => x.class === 'text')) {
    const item = inventory.get(e.path);
    if (!item) throw new Error(`${e.path} is in the page list but not in the inventory`);
    writeFileSync(join(out, `${pageFile(e.path)}.md`), textPageMarkdown(item, readPageDump(site, e.path).blocks, site));
    written.push(e.path);
  }
  console.log(`${site}: ${written.length} standard pages → ${written.join(' ')}`);
}
