import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCache } from './cache.ts';
import { applySeoEdits, loadEdits } from './edits.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

export interface InventoryItem {
  id: number;
  type: 'page' | 'post';
  slug: string;
  path: string;
  title: string;
  /** post_date_gmt */
  date: string;
  /** post_modified_gmt */
  modified: string;
  seoTitle: string;
  seoDescription: string;
  inSitemap: boolean;
}

export function buildPath(
  item: { type: 'page' | 'post'; slug: string; parent: number },
  parentsById: Record<number, { slug: string; parent: number }>,
  site: SiteId,
): string {
  if (item.type === 'post') return SITES[site].postPath(item.slug);
  const parts = [item.slug];
  let parent = item.parent;
  const seen = new Set<number>();
  while (parent && parentsById[parent] && !seen.has(parent)) {
    seen.add(parent);
    parts.unshift(parentsById[parent].slug);
    parent = parentsById[parent].parent;
  }
  return `/${parts.join('/')}/`;
}

export function resolveYoast(template: string, vars: { title: string; sitename: string }): string {
  return template
    .replace(/%%(\w+)%%/g, (_, name: string) =>
      name === 'title' ? vars.title : name === 'sitename' ? vars.sitename : name === 'sep' ? '|' : '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function sitemapPaths(site: SiteId): Set<string> {
  const file = join(REPO_ROOT, 'tools/migrate/data', `${site}-sitemap-2026-03-18.txt`);
  return new Set(readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
}

export function buildInventory(site: SiteId): InventoryItem[] {
  const posts = readCache(site, 'posts');
  const options = new Map(readCache(site, 'options').map((o) => [o.option_name, o.option_value ?? '']));
  const sitename = options.get('blogname') ?? '';
  const frontPage = Number(options.get('page_on_front') ?? 0);
  const meta = new Map<string, string>();
  const yoastKeys = (m: { meta_key: string | null }) => m.meta_key === '_yoast_wpseo_title' || m.meta_key === '_yoast_wpseo_metadesc';
  for (const m of readCache(site, 'postmeta', yoastKeys)) meta.set(`${m.post_id}:${m.meta_key}`, m.meta_value ?? '');
  const parentsById: Record<number, { slug: string; parent: number }> = {};
  for (const p of posts) {
    if (p.post_type === 'page') parentsById[Number(p.ID)] = { slug: p.post_name ?? '', parent: Number(p.post_parent) };
  }
  const inSitemap = sitemapPaths(site);
  const items: InventoryItem[] = [];
  for (const p of posts) {
    if (p.post_status !== 'publish' || (p.post_type !== 'page' && p.post_type !== 'post')) continue;
    const id = Number(p.ID);
    const type = p.post_type;
    const slug = p.post_name ?? '';
    const path = id === frontPage ? '/' : buildPath({ type, slug, parent: Number(p.post_parent) }, parentsById, site);
    const title = p.post_title ?? '';
    const vars = { title, sitename };
    items.push({
      id,
      type,
      slug,
      path,
      title,
      date: p.post_date_gmt ?? '',
      modified: p.post_modified_gmt ?? '',
      seoTitle: resolveYoast(meta.get(`${id}:_yoast_wpseo_title`) ?? '', vars) || title,
      seoDescription: resolveYoast(meta.get(`${id}:_yoast_wpseo_metadesc`) ?? '', vars),
      inSitemap: inSitemap.has(path),
    });
  }
  return items.sort((a, b) => a.path.localeCompare(b.path));
}

export function readInventory(site: SiteId): InventoryItem[] {
  return JSON.parse(readFileSync(join(REPO_ROOT, SITES[site].dir, 'migrate/inventory.json'), 'utf8'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const items = applySeoEdits(buildInventory(site), loadEdits(site));
  const dir = join(REPO_ROOT, SITES[site].dir, 'migrate');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'inventory.json'), JSON.stringify(items, null, 2) + '\n');
  const paths = new Set(items.map((i) => i.path));
  const missing = [...sitemapPaths(site)].filter((p) => !paths.has(p));
  const pages = items.filter((i) => i.type === 'page');
  console.log(`${site}: ${pages.length} published pages (${pages.filter((i) => i.inSitemap).length} in sitemap), ${items.length - pages.length} posts`);
  console.log(`${site}: sitemap paths missing from the inventory: ${missing.length ? missing.join(' ') : 'none'}`);
}
