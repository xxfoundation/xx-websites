import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Block } from './elementor.ts';
import { readCache } from './cache.ts';
import { readInventory } from './inventory.ts';
import { rewriteHref } from './links.ts';
import { blogPaths, currentPaths, droppedPaths, normalizePath, type Redirect } from './redirects.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

export interface RelinkContext {
  site: SiteId;
  /** Addresses that answer on this site: pages, posts, redirect sources, files. */
  live: Set<string>;
  redirects: Map<string, string>;
  /** Every page this site has, archived and dropped ones too: their addresses are this site's, never the other's. */
  ownPages?: Set<string>;
  /** The other site: content cloned from it links to its pages as if they were local. */
  other?: { domain: string; live: Set<string>; redirects?: Map<string, string> };
}

/**
 * Where an internal link should point: a live address on this site (through old redirects and old post
 * prefixes), else the same page on the other site as an absolute link, else null (the link goes, its text stays).
 * External links are returned unchanged.
 */
export function resolveInternal(href: string, ctx: RelinkContext): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return href;
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const suffix = cut === -1 ? '' : href.slice(cut);
  const candidates = [path];
  const old = /^\/(?:blog|archive)\/([^/]+)\/$/.exec(path);
  if (old) candidates.push(`/${old[1]}/`, `/blog/${old[1]}/`);
  // A forward may land on a section (/#join-xx): the page is what must answer, and the target's section wins.
  const isLive = (set: Set<string>, p: string) => set.has(p.split('#')[0]);
  const withSuffix = (p: string) => (p.includes('#') ? p : p + suffix);
  const ends: string[] = [];
  for (const c of candidates) {
    if (ctx.live.has(c)) return c + suffix;
    let cur = c;
    for (let i = 0; i < 5 && ctx.redirects.has(cur); i++) cur = ctx.redirects.get(cur)!;
    if (!cur.startsWith('/')) return cur;
    if (cur !== c && isLive(ctx.live, cur)) return withSuffix(cur);
    ends.push(c, cur);
  }
  if (ctx.other) {
    for (const e of ends) if (isLive(ctx.other.live, e)) return `https://${ctx.other.domain}${withSuffix(e)}`;
    // A page the other site dropped forwards somewhere: link straight to where it lands.
    for (const e of ends) {
      if (ctx.ownPages?.has(e)) continue;
      let cur = e;
      for (let i = 0; i < 5 && ctx.other.redirects?.has(cur); i++) cur = ctx.other.redirects.get(cur)!;
      if (cur === e) continue;
      if (!cur.startsWith('/')) return cur;
      if (isLive(ctx.other.live, cur)) return `https://${ctx.other.domain}${withSuffix(cur)}`;
    }
  }
  return null;
}

const relinkHtml = (html: string, ctx: RelinkContext) =>
  html.replace(/<a href="(\/[^"]*)">([\s\S]*?)<\/a>/g, (_m, h: string, text: string) => {
    const to = resolveInternal(h, ctx);
    return to === null ? text : `<a href="${to}">${text}</a>`;
  });
const relinkHref = (h: string | null, ctx: RelinkContext) => (h === null ? null : resolveInternal(h, ctx));

export function relinkBlocks(blocks: Block[], ctx: RelinkContext): Block[] {
  return blocks.map((b): Block => {
    switch (b.kind) {
      case 'heading': return b.href === undefined ? b : { ...b, href: relinkHref(b.href, ctx) };
      case 'text': return { ...b, html: relinkHtml(b.html, ctx) };
      case 'button': return { ...b, href: relinkHref(b.href, ctx) };
      case 'list': return { ...b, items: b.items.map((i) => ({ ...i, href: relinkHref(i.href, ctx) })) };
      case 'toggle': return { ...b, items: b.items.map((i) => ({ ...i, html: relinkHtml(i.html, ctx) })) };
      case 'card': return { ...b, html: relinkHtml(b.html, ctx), href: relinkHref(b.href, ctx) };
      default: return b;
    }
  });
}

function publicFiles(site: SiteId): string[] {
  const root = join(REPO_ROOT, SITES[site].dir, 'public');
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { const rel = p.slice(root.length); out.push(rel, encodeURI(rel)); }
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}

/** Markdown links and inline HTML anchors; dead internal links keep only their text. */
export function relinkMarkdown(md: string, ctx: RelinkContext): string {
  return relinkHtml(
    md.replace(/\[([^\]]*)\]\((\/[^)\s]*)\)/g, (_m, text: string, h: string) => {
      const to = resolveInternal(h, ctx);
      return to === null ? text : `[${text}](${to})`;
    }),
    ctx,
  );
}

function context(site: SiteId): RelinkContext {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const read = (f: string): Redirect[] => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : []);
  const kept = read('redirects.json');
  // Every enabled exact rule of the old site counts for links in its own content (not only the ones still used in 2025).
  const redirects = new Map<string, string>();
  for (const r of readCache(site, 'redirection_items')) {
    if (r.status !== 'enabled' || r.regex !== '0') continue;
    const to = rewriteHref(r.action_data ?? '', site);
    if (to) redirects.set(normalizePath(r.url ?? ''), /^[a-z][a-z0-9+.-]*:/i.test(to) ? to : normalizePath(to));
  }
  for (const r of kept) redirects.set(r.from, r.to);
  const dropped = new Set(droppedPaths(site));
  const other: SiteId = site === 'xxn' ? 'xxf' : 'xxn';
  const otherDir = join(REPO_ROOT, SITES[other].dir, 'redirects.json');
  const otherKept: Redirect[] = existsSync(otherDir) ? JSON.parse(readFileSync(otherDir, 'utf8')) : [];
  return {
    site,
    // A dropped page answers only as a forward: links to it go straight to where it lands.
    live: new Set([...currentPaths(site), ...blogPaths(site), ...kept.map((r) => r.from).filter((f) => !dropped.has(f)), ...publicFiles(site), '/rss.xml', '/search/']),
    redirects,
    ownPages: new Set(readInventory(site).filter((i) => i.type === 'page').map((i) => i.path)),
    other: { domain: SITES[other].domain, live: new Set([...currentPaths(other), ...blogPaths(other)]), redirects: new Map(otherKept.map((r) => [r.from, r.to])) },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const ctx = context(site);
  const dir = join(REPO_ROOT, SITES[site].dir);
  let changed = 0;
  const rewrite = (file: string, fn: (s: string) => string) => {
    const before = readFileSync(file, 'utf8');
    const after = fn(before);
    if (after !== before) { writeFileSync(file, after); changed++; }
  };
  const jsonBlocks = (file: string) =>
    rewrite(file, (s) => {
      const data = JSON.parse(s);
      data.blocks = relinkBlocks(data.blocks, ctx);
      return JSON.stringify(data, null, 2) + '\n';
    });
  for (const f of readdirSync(join(dir, 'migrate/pages'))) jsonBlocks(join(dir, 'migrate/pages', f));
  jsonBlocks(join(dir, 'migrate/footer.json'));
  rewrite(join(dir, 'src/data/menus.json'), (s) => s.replace(/"href": "(\/[^"]*)"/g, (_m, h: string) => `"href": "${resolveInternal(h, ctx) ?? h}"`));
  for (const f of readdirSync(join(dir, 'src/content/blog')).filter((f) => f.endsWith('.md'))) {
    rewrite(join(dir, 'src/content/blog', f), (s) => relinkMarkdown(s, ctx));
  }
  console.log(`${site}: relinked ${changed} files`);
}
