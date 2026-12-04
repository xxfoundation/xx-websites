import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCache } from './cache.ts';
import { loadElementor } from './dump-pages.ts';
import { applyEdits, loadEdits } from './edits.ts';
import { blogPaths, currentPaths, droppedPaths } from './redirects.ts';
import { extractBlocks, plainText } from './elementor.ts';
import { readInventory, type InventoryItem } from './inventory.ts';
import { rewriteHref } from './links.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

export interface MenuItem {
  label: string;
  href: string;
  children: MenuItem[];
}

export interface NavRow {
  id: number;
  menu: string;
  title: string;
  order: number;
  type: 'post_type' | 'custom' | 'taxonomy';
  objectId: number;
  url: string;
  parent: number;
}

export function buildMenusFrom(rows: NavRow[], inventory: InventoryItem[], site: SiteId): Record<string, MenuItem[]> {
  const byId = new Map(inventory.map((i) => [i.id, i]));
  const resolved = new Map<number, MenuItem>();
  const sorted = [...rows].sort((a, b) => a.order - b.order);
  for (const r of sorted) {
    let href: string | null = null;
    let label = plainText(r.title);
    if (r.type === 'post_type') {
      const target = byId.get(r.objectId);
      if (target) {
        href = target.path;
        label ||= target.title;
      }
    } else if (r.type === 'custom') {
      href = r.url ? rewriteHref(r.url, site) : null;
    }
    if (href && label) resolved.set(r.id, { label, href, children: [] });
  }
  const menus: Record<string, MenuItem[]> = {};
  for (const r of sorted) {
    const item = resolved.get(r.id);
    if (!item) continue;
    const parent = resolved.get(r.parent);
    if (parent) parent.children.push(item);
    else if (!r.parent) (menus[r.menu] ??= []).push(item);
  }
  return menus;
}

/** Drop items that point at pages which are not live; a dropdown with no children left goes too. */
export function pruneMenu(items: MenuItem[], isLive: (href: string) => boolean): MenuItem[] {
  return items.flatMap((item) => {
    const children = pruneMenu(item.children, isLive);
    if (item.href === '#' || item.href === '') return children.length ? [{ ...item, children }] : [];
    if (item.href.startsWith('/') && !isLive(item.href)) return [];
    return [{ ...item, children }];
  });
}

/** Items for a page merged into another (Mission → the landing page) follow its forward to the section. */
export function followForwards(items: MenuItem[], forwards: Map<string, string>): MenuItem[] {
  return items.map((item) => ({ ...item, href: forwards.get(item.href) ?? item.href, children: followForwards(item.children, forwards) }));
}

/** Concatenate menus by name, keeping the first item for each link. */
export function combineMenus(menus: Record<string, MenuItem[]>, names: string[]): MenuItem[] {
  const seen = new Set<string>();
  const out: MenuItem[] = [];
  for (const name of names) {
    for (const item of menus[name] ?? []) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      out.push(item);
    }
  }
  return out;
}

function navRows(site: SiteId): NavRow[] {
  const items = readCache(site, 'posts', (p) => p.post_type === 'nav_menu_item' && p.post_status === 'publish');
  const ids = new Set(items.map((i) => i.ID));
  const meta = new Map<string, Record<string, string>>();
  for (const m of readCache(site, 'postmeta', (r) => ids.has(r.post_id) && (r.meta_key ?? '').startsWith('_menu_item_'))) {
    (meta.get(m.post_id ?? '') ?? meta.set(m.post_id ?? '', {}).get(m.post_id ?? '')!)[m.meta_key ?? ''] = m.meta_value ?? '';
  }
  const menuTaxonomy = new Map(
    readCache(site, 'term_taxonomy', (t) => t.taxonomy === 'nav_menu').map((t) => [t.term_taxonomy_id, t.term_id]),
  );
  const termNames = new Map(readCache(site, 'terms').map((t) => [t.term_id, t.name ?? '']));
  const menuOf = new Map<string, string>();
  for (const rel of readCache(site, 'term_relationships', (r) => ids.has(r.object_id))) {
    const termId = menuTaxonomy.get(rel.term_taxonomy_id);
    if (termId) menuOf.set(rel.object_id ?? '', termNames.get(termId) ?? '');
  }
  return items.map((i) => {
    const m = meta.get(i.ID ?? '') ?? {};
    return {
      id: Number(i.ID),
      menu: menuOf.get(i.ID ?? '') ?? '',
      title: i.post_title ?? '',
      order: Number(i.menu_order),
      type: (m._menu_item_type as NavRow['type']) ?? 'custom',
      objectId: Number(m._menu_item_object_id ?? 0),
      url: m._menu_item_url ?? '',
      parent: Number(m._menu_item_menu_item_parent ?? 0),
    };
  });
}

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const menus = buildMenusFrom(navRows(site), readInventory(site), site);
  const migrate = join(REPO_ROOT, SITES[site].dir, 'migrate');
  writeFileSync(join(migrate, 'menus-all.json'), JSON.stringify(menus, null, 2) + '\n');
  const count = (items: MenuItem[]): number => items.reduce((n, i) => n + 1 + count(i.children), 0);
  for (const [name, items] of Object.entries(menus)) console.log(`${site}: menu "${name}": ${count(items)} items (${items.map((i) => i.label).join(' · ')})`);
  const header = arg('--header');
  const footer = arg('--footer');
  const footerTemplate = arg('--footer-template');
  if (header !== undefined && footer !== undefined) {
    const dataDir = join(REPO_ROOT, SITES[site].dir, 'src/data');
    mkdirSync(dataDir, { recursive: true });
    const names = footer.split(',').map((n) => n.trim()).filter(Boolean);
    const live = new Set([...currentPaths(site), ...blogPaths(site)]);
    const isLive = (href: string) => live.has(href.split(/[?#]/)[0]);
    const overridesFile = join(migrate, 'redirect-overrides.json');
    const overrides: { from: string; to: string | null }[] = existsSync(overridesFile) ? JSON.parse(readFileSync(overridesFile, 'utf8')) : [];
    const dropped = new Set(droppedPaths(site));
    const forwards = new Map(overrides.filter((o) => dropped.has(o.from) && o.to?.startsWith('/')).map((o) => [o.from, o.to!]));
    const tidy = (items: MenuItem[]) => pruneMenu(followForwards(items, forwards), isLive);
    const data = { header: tidy(menus[header] ?? []), footer: tidy(combineMenus(menus, names)) };
    writeFileSync(join(dataDir, 'menus.json'), JSON.stringify(data, null, 2) + '\n');
    console.log(`${site}: wrote src/data/menus.json (header "${header}", footer ${names.map((n) => `"${n}"`).join(' + ') || 'none'})`);
  }
  if (footerTemplate) {
    // The old footer template carries text the new footer must keep (the legal disclaimer, contact).
    const { dataById, ctx } = loadElementor(site);
    const blocks = applyEdits('footer', extractBlocks(dataById.get(Number(footerTemplate)) ?? [], ctx), loadEdits(site));
    writeFileSync(join(migrate, 'footer.json'), JSON.stringify({ template: Number(footerTemplate), blocks }, null, 2) + '\n');
    console.log(`${site}: wrote migrate/footer.json (${blocks.length} blocks from template ${footerTemplate})`);
  }
}
