// A site's page addresses, read from its committed files. Kept free of the HTML-cleaning modules so the build can use it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOCALE_CODES } from '../../packages/design/src/i18n.ts';
import { readInventory } from './inventory.ts';
import { REPO_ROOT, SITES } from './sites.ts';
import type { SiteId } from './types.ts';

/** The locale address folders (/de/, /es/, …). */
export const LANGS = LOCALE_CODES;

type PageListEntry = { path: string; class: string };

function pageList(site: SiteId): PageListEntry[] | null {
  const list = join(REPO_ROOT, SITES[site].dir, 'migrate/page-list.json');
  return existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : null;
}

/** Pages the approved page list drops (each forwards through redirect-overrides.json). */
export function droppedPaths(site: SiteId): string[] {
  return (pageList(site) ?? []).filter((e) => e.class === 'drop').map((e) => e.path);
}

/** Current addresses: the approved page list when it exists, else the archived sitemap's addresses. */
export function currentPaths(site: SiteId): string[] {
  const entries = pageList(site);
  if (entries) return entries.filter((e) => e.class === 'designed' || e.class === 'text').map((e) => e.path);
  return readInventory(site).filter((i) => i.inSitemap).map((i) => i.path);
}

/** The addresses (`oldPath`) of the posts in a folder of post files. */
function postPathsIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => /^oldPath: (.+)$/m.exec(readFileSync(join(dir, f), 'utf8'))?.[1]?.trim() ?? '')
    .filter(Boolean);
}

export function blogPaths(site: SiteId): string[] {
  return postPathsIn(join(REPO_ROOT, SITES[site].dir, 'src/content/blog'));
}

/** Posts written for the new site (sites/<site>/posts/, copied into the blog): no WordPress address ever led to them. */
export function newPostPaths(site: SiteId): string[] {
  return postPathsIn(join(REPO_ROOT, SITES[site].dir, 'posts')).sort();
}

/** The English pages that have a copy in every locale: current pages, blog posts, the blog list and search. */
export function localizedPaths(site: SiteId): string[] {
  return [...new Set([...currentPaths(site), ...blogPaths(site), '/blog/', '/search/'])].sort();
}
