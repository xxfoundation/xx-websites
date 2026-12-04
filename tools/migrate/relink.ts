import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Block } from './elementor.ts';
import { blogPaths, currentPaths, type Redirect } from './redirects.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

export interface RelinkContext {
  site: SiteId;
  live: Set<string>;
  redirects: Map<string, string>;
}

/** Point an internal link straight at the live page it ends up on; anything else is returned unchanged. */
export function resolveInternal(href: string, ctx: RelinkContext): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href;
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const suffix = cut === -1 ? '' : href.slice(cut);
  const candidates = [path];
  const old = /^\/(?:blog|archive)\/([^/]+)\/$/.exec(path);
  if (old) candidates.push(`/${old[1]}/`, `/blog/${old[1]}/`);
  for (const c of candidates) {
    if (ctx.live.has(c)) return c + suffix;
    let cur = c;
    for (let i = 0; i < 5 && ctx.redirects.has(cur); i++) cur = ctx.redirects.get(cur)!;
    if (cur !== c && (ctx.live.has(cur) || !cur.startsWith('/'))) return cur + (cur.startsWith('/') ? suffix : '');
  }
  return href;
}

const relinkHtml = (html: string, ctx: RelinkContext) => html.replace(/href="(\/[^"]*)"/g, (_m, h: string) => `href="${resolveInternal(h, ctx)}"`);
const relinkHref = (h: string | null, ctx: RelinkContext) => (h === null ? null : resolveInternal(h, ctx));

export function relinkBlocks(blocks: Block[], ctx: RelinkContext): Block[] {
  return blocks.map((b): Block => {
    switch (b.kind) {
      case 'text': return { ...b, html: relinkHtml(b.html, ctx) };
      case 'button': return { ...b, href: relinkHref(b.href, ctx) };
      case 'list': return { ...b, items: b.items.map((i) => ({ ...i, href: relinkHref(i.href, ctx) })) };
      case 'toggle': return { ...b, items: b.items.map((i) => ({ ...i, html: relinkHtml(i.html, ctx) })) };
      case 'card': return { ...b, html: relinkHtml(b.html, ctx), href: relinkHref(b.href, ctx) };
      default: return b;
    }
  });
}

function context(site: SiteId): RelinkContext {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const read = (f: string): Redirect[] => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : []);
  return {
    site,
    live: new Set([...currentPaths(site), ...blogPaths(site)]),
    redirects: new Map(read('redirects.json').map((r) => [r.from, r.to])),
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
  rewrite(join(dir, 'src/data/menus.json'), (s) => s.replace(/"href": "(\/[^"]*)"/g, (_m, h: string) => `"href": "${resolveInternal(h, ctx)}"`));
  for (const f of readdirSync(join(dir, 'src/content/blog')).filter((f) => f.endsWith('.md'))) {
    rewrite(join(dir, 'src/content/blog', f), (s) =>
      s.replace(/\]\((\/[^)\s]*)\)/g, (_m, h: string) => `](${resolveInternal(h, ctx)})`).replace(/href="(\/[^"]*)"/g, (_m, h: string) => `href="${resolveInternal(h, ctx)}"`),
    );
  }
  console.log(`${site}: relinked ${changed} files`);
}
