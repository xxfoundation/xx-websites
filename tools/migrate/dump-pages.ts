import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCache } from './cache.ts';
import { blocksFromRenderedHtml, extractBlocks, postContentBlocks, type Block, type ElementorNode, type ExtractContext } from './elementor.ts';
import { applyEdits, loadEdits } from './edits.ts';
import { applyMerges, loadMerges } from './merges.ts';
import { readInventory } from './inventory.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

export interface PageDump {
  path: string;
  title: string;
  source: 'elementor' | 'post_content' | 'wayback';
  blocks: Block[];
}

/** `/messenger/tech-specs/` → `messenger__tech-specs`, `/` → `index`. */
export function pageFile(path: string): string {
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return trimmed ? trimmed.split('/').join('__') : 'index';
}

/** Elementor data for published pages, posts and templates, plus a template resolver. */
export function loadElementor(site: SiteId): { dataById: Map<number, ElementorNode[]>; ctx: ExtractContext; contentById: Map<number, string> } {
  const wanted = new Set<string>();
  const contentById = new Map<number, string>();
  const templateIds = new Map<string, number>();
  for (const p of readCache(site, 'posts')) {
    if (p.post_status !== 'publish') continue;
    if (p.post_type === 'elementor_library' && !templateIds.has(p.post_title ?? '')) templateIds.set(p.post_title ?? '', Number(p.ID));
    if (p.post_type === 'page' || p.post_type === 'post' || p.post_type === 'elementor_library') {
      wanted.add(p.ID ?? '');
      contentById.set(Number(p.ID), p.post_content ?? '');
    }
  }
  const dataById = new Map<number, ElementorNode[]>();
  for (const m of readCache(site, 'postmeta', (r) => r.meta_key === '_elementor_data' && wanted.has(r.post_id ?? ''))) {
    try {
      dataById.set(Number(m.post_id), JSON.parse(m.meta_value ?? '[]'));
    } catch {
      console.warn(`${site}: unparseable _elementor_data on post ${m.post_id}`);
    }
  }
  const ctx: ExtractContext = {
    site,
    resolveTemplate: (id) => dataById.get(Number(id)),
    resolveTemplateByTitle: (title) => {
      const id = templateIds.get(title);
      return id === undefined ? undefined : dataById.get(id);
    },
  };
  return { dataById, ctx, contentById };
}

export function pagesDir(site: SiteId): string {
  return join(REPO_ROOT, SITES[site].dir, 'migrate/pages');
}

export function readPageDump(site: SiteId, path: string): PageDump {
  return JSON.parse(readFileSync(join(pagesDir(site), `${pageFile(path)}.json`), 'utf8'));
}

function overrides(argv: string[]): Map<string, string> {
  const out = new Map<string, string>();
  argv.forEach((a, i) => {
    if (a !== '--override') return;
    const [path, file] = (argv[i + 1] ?? '').split('=');
    if (path && file) out.set(path, resolve(file));
  });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const { dataById, ctx, contentById } = loadElementor(site);
  const over = overrides(process.argv);
  const edits = loadEdits(site);
  const dir = pagesDir(site);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const unhandled: Record<string, string[]> = {};
  const dumps = new Map<string, PageDump>();
  for (const item of readInventory(site).filter((i) => i.type === 'page')) {
    let dump: PageDump;
    const overrideFile = over.get(item.path);
    if (overrideFile) {
      dump = { path: item.path, title: item.title, source: 'wayback', blocks: blocksFromRenderedHtml(readFileSync(overrideFile, 'utf8'), site) };
    } else if (dataById.has(item.id)) {
      dump = { path: item.path, title: item.title, source: 'elementor', blocks: extractBlocks(dataById.get(item.id)!, ctx) };
    } else {
      dump = { path: item.path, title: item.title, source: 'post_content', blocks: postContentBlocks(contentById.get(item.id) ?? '', site) };
    }
    dump.blocks = applyEdits(item.path, dump.blocks, edits);
    for (const b of dump.blocks) if (b.kind === 'unhandled') (unhandled[b.widgetType] ??= []).push(item.path);
    dumps.set(item.path, dump);
  }
  // Recorded merges run once every page is extracted and edited.
  const merged = applyMerges(new Map([...dumps].map(([p, d]) => [p, d.blocks])), loadMerges(site));
  for (const [path, dump] of dumps) {
    writeFileSync(join(dir, `${pageFile(path)}.json`), JSON.stringify({ ...dump, blocks: merged.get(path)! }, null, 2) + '\n');
  }
  const count = dumps.size;
  writeFileSync(join(dir, '..', 'unhandled-widgets.json'), JSON.stringify(unhandled, null, 2) + '\n');
  console.log(`${site}: ${count} pages dumped; unhandled widget types: ${Object.entries(unhandled).map(([k, v]) => `${k}(${v.length})`).join(' ') || 'none'}`);
}
