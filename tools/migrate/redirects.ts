import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve as resolvePath, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCache } from './cache.ts';
import { readInventory } from './inventory.ts';
import { rewriteHref } from './links.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { Row, SiteId } from './types.ts';

export interface Redirect {
  from: string;
  to: string;
  note?: string;
}

export const LANGS = ['de', 'es', 'ja', 'ko', 'pt', 'ru', 'tr', 'uk', 'zh'];

const isFileLike = (path: string) => /\.[A-Za-z0-9]{2,5}$/.test(path);

/** Leading slash always; trailing slash unless the path names a file. Query and hash are dropped. */
export function normalizePath(p: string): string {
  let path = p.split(/[?#]/)[0].trim();
  if (!path.startsWith('/')) path = `/${path}`;
  // "/xxcMixwhitepaper.pdf/" names a file: a folder called x.pdf is not served as a page by static file servers.
  if (/\.[A-Za-z0-9]{2,5}\/$/.test(path)) path = path.slice(0, -1);
  if (!isFileLike(path) && !path.endsWith('/')) path = `${path}/`;
  return path.replace(/\/{2,}/g, '/');
}

function normalizeTarget(to: string, site: SiteId): string | null {
  const rewritten = rewriteHref(to, site);
  if (rewritten === null) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(rewritten)) return rewritten; // absolute URL or mailto:
  // A forward may land on a section of a page (/welcome/ → /#join-xx, since Welcome merged into the home page).
  const hash = rewritten.includes('#') ? rewritten.slice(rewritten.indexOf('#')) : '';
  return normalizePath(rewritten) + (hash.length > 1 ? hash : '');
}

/**
 * The redirects to carry: enabled, exact-match rules used in 2025, plus overrides. Chains resolve
 * through every enabled exact rule. A redirect is kept only when it lands somewhere that exists:
 * an external URL, or an address in `targets` (pages, posts, copied files), or a language version
 * of one. A rule whose source is itself in `targets` is dropped.
 */
export function buildRedirects(
  rules: Row[],
  overrides: { from: string; to: string | null }[],
  targets: Set<string>,
  site: SiteId,
  /** Told about each rule used in 2025 that lands on nothing, so a lost address is never silent. */
  onDrop: (from: string, to: string) => void = () => {},
): Redirect[] {
  const exact = rules.filter((r) => r.status === 'enabled' && r.regex === '0');
  const used = exact.filter((r) => Number(r.last_count ?? 0) > 0 && (r.last_access ?? '') >= '2025-01-01');
  const target = new Map<string, string | null>();
  for (const r of exact) {
    const from = normalizePath(r.url ?? '');
    if (!target.has(from)) target.set(from, normalizeTarget(r.action_data ?? '', site));
  }
  const order: string[] = [];
  for (const r of used) {
    const from = normalizePath(r.url ?? '');
    if (!order.includes(from)) order.push(from);
  }
  for (const o of overrides) {
    const from = normalizePath(o.from);
    if (!order.includes(from)) order.push(from);
    target.set(from, o.to === null ? null : normalizeTarget(o.to, site));
  }
  const isExternal = (to: string) => /^[a-z][a-z0-9+.-]*:/i.test(to);
  const stripLang = (p: string) => {
    const m = /^\/([a-z]{2})(\/.*)$/.exec(p);
    return m && LANGS.includes(m[1]) ? m[2] : null;
  };
  const exists = (to: string) => {
    const page = to.split('#')[0];
    return isExternal(to) || targets.has(page) || targets.has(stripLang(page) ?? '\0');
  };
  const resolve = (to: string): string => {
    const seen = new Set<string>();
    let cur = to;
    while (!exists(cur) && target.get(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = target.get(cur)!;
    }
    return cur;
  };
  const out: Redirect[] = [];
  for (const from of order) {
    const to = target.get(from);
    if (!to || targets.has(from)) continue;
    const final = resolve(to);
    if (final === from) continue;
    if (!exists(final)) { onDrop(from, final); continue; }
    out.push({ from, to: final });
  }
  return out;
}

/** Old addresses of current posts: xx.network's 2021–22 /archive/, xxfoundation.org's pre-2022 /blog/ and /archive/. */
export function postAliases(site: SiteId, postPaths: string[]): Redirect[] {
  return postPaths.flatMap((path) => {
    const slug = path.replace(/^\/(blog\/)?|\/$/g, '');
    const olds = site === 'xxn' ? [`/archive/${slug}/`] : [`/blog/${slug}/`, `/archive/${slug}/`];
    return olds.filter((from) => from !== path).map((from) => ({ from, to: path, note: 'old post address' }));
  });
}

/**
 * A post renamed in WordPress kept its earlier slugs (`_wp_old_slug`), and WordPress forwarded them; so do we, under
 * every prefix the site used for posts. Slugs WordPress parked as `__trashed` and posts not built here are skipped.
 */
export function oldSlugAliases(site: SiteId, posts: { id: number; path: string }[], rows: Row[], built: Set<string>): Redirect[] {
  const pathOf = new Map(posts.filter((p) => built.has(p.path)).map((p) => [String(p.id), p.path]));
  return rows.flatMap((r) => {
    const path = pathOf.get(String(r.post_id));
    const slug = String(r.meta_value ?? '').trim();
    if (r.meta_key !== '_wp_old_slug' || !path || !slug || slug.includes('__trashed')) return [];
    const olds = site === 'xxn' ? [`/blog/${slug}/`, `/archive/${slug}/`] : [`/${slug}/`, `/blog/${slug}/`, `/archive/${slug}/`];
    return olds.filter((from) => from !== path).map((from) => ({ from, to: path, note: 'old post address' }));
  });
}

/** Where an old file address is copied inside the site's public folder; backup data must not reach outside it. */
export function publicPath(publicDir: string, address: string): string {
  let path = address;
  try { path = decodeURI(address); } catch { /* keep */ }
  path = path.replace(/%2e/gi, '.');
  const out = resolvePath(publicDir, `.${path}`);
  if (!out.startsWith(publicDir + sep)) throw new Error(`file address ${address} resolves outside ${publicDir}`);
  return out;
}

/** Old file-like addresses (e.g. /xx-whitepaper-v1.3.pdf) that point at a local document: served as a copy of it. */
export function fileCopies(redirects: Redirect[]): { from: string; to: string }[] {
  return redirects.filter((r) => isFileLike(r.from) && r.to.startsWith('/wp-content/uploads/')).map(({ from, to }) => ({ from, to }));
}

/**
 * Stage 1: an old rule for a translated address wins over the generic language forward, and a rule that
 * lands on a translated address is pointed straight at the forward's English page (one hop, not two).
 */
export function mergeStage1(built: Redirect[], lang: Redirect[]): { redirects: Redirect[]; lang: Redirect[] } {
  const forward = new Map(lang.map((r) => [r.from, r.to]));
  const taken = new Set(built.map((r) => r.from));
  return {
    redirects: built.map((r) => (forward.has(r.to) ? { ...r, to: forward.get(r.to)! } : r)),
    lang: lang.filter((r) => !taken.has(r.from)),
  };
}

export function languageForwards(paths: string[]): Redirect[] {
  return paths.flatMap((path) => LANGS.map((lang) => ({ from: `/${lang}${path}`, to: path, note: 'stage1-lang' })));
}

/**
 * A page dropped in favour of another (the redundancy pass) had language versions too: they follow its forward.
 * Stage 2 points these at the target's translation.
 */
export function droppedLanguageForwards(built: Redirect[], dropped: string[]): Redirect[] {
  const to = new Map(built.map((r) => [r.from, r.to]));
  return dropped.filter((p) => to.has(p)).flatMap((p) => LANGS.map((lang) => ({ from: `/${lang}${p}`, to: to.get(p)!, note: 'stage1-lang' })));
}

/**
 * Every translated address forwards to its English page until stage 2: pages, blog posts, and the
 * pages dropped (which follow their own forward).
 */
export function stage1LanguageForwards(pages: string[], posts: string[], built: Redirect[], dropped: string[]): Redirect[] {
  return [...languageForwards([...pages, ...posts]), ...droppedLanguageForwards(built, dropped)];
}

/** Pages the approved page list drops (each forwards through redirect-overrides.json). */
export function droppedPaths(site: SiteId): string[] {
  const list = join(REPO_ROOT, SITES[site].dir, 'migrate/page-list.json');
  if (!existsSync(list)) return [];
  const entries: { path: string; class: string }[] = JSON.parse(readFileSync(list, 'utf8'));
  return entries.filter((e) => e.class === 'drop').map((e) => e.path);
}

/** Current addresses: the approved page list when it exists, else the archived sitemap's addresses. */
export function currentPaths(site: SiteId): string[] {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const list = join(dir, 'migrate/page-list.json');
  if (existsSync(list)) {
    const entries: { path: string; class: string }[] = JSON.parse(readFileSync(list, 'utf8'));
    return entries.filter((e) => e.class === 'designed' || e.class === 'text').map((e) => e.path);
  }
  return readInventory(site).filter((i) => i.inSitemap).map((i) => i.path);
}

export function blogPaths(site: SiteId): string[] {
  const dir = join(REPO_ROOT, SITES[site].dir, 'src/content/blog');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => /^oldPath: (.+)$/m.exec(readFileSync(join(dir, f), 'utf8'))?.[1]?.trim() ?? '')
    .filter(Boolean);
}

function uploadPaths(site: SiteId): string[] {
  const root = join(REPO_ROOT, SITES[site].dir, 'public');
  const out: string[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(encodeURI(p.slice(root.length)));
    }
  };
  walk(join(root, 'wp-content/uploads'));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const dir = join(REPO_ROOT, SITES[site].dir);
  const overridesFile = join(dir, 'migrate/redirect-overrides.json');
  const overrides = existsSync(overridesFile) ? JSON.parse(readFileSync(overridesFile, 'utf8')) : [];
  const pages = currentPaths(site);
  const targets = new Set([...pages, ...blogPaths(site), ...uploadPaths(site)]);
  const dropped: string[] = [];
  const built = buildRedirects(readCache(site, 'redirection_items'), overrides, targets, site, (from, to) => dropped.push(`  ${from} → ${to} (dropped: lands on nothing)`));
  // Mostly rules to posts WordPress had already unpublished; listed with the kept ones below.
  console.log(`${site}: ${dropped.length} rules used in 2025 land on nothing and are dropped`);
  for (const d of dropped) console.log(d);
  const taken = new Set([...built.map((r) => r.from), ...pages]);
  const lang = stage1LanguageForwards(pages, blogPaths(site), built, droppedPaths(site));
  const posts = readInventory(site).filter((i) => i.type === 'post');
  const oldSlugs = readCache(site, 'postmeta', (r) => r.meta_key === '_wp_old_slug');
  const aliases = [...postAliases(site, blogPaths(site)), ...oldSlugAliases(site, posts, oldSlugs, new Set(blogPaths(site)))];
  const merged = mergeStage1([...built, ...aliases.filter((a, i) => !taken.has(a.from) && aliases.findIndex((b) => b.from === a.from) === i)], lang);
  const redirects = merged.redirects;
  for (const c of fileCopies(redirects)) {
    copyFileSync(publicPath(join(dir, 'public'), c.to), publicPath(join(dir, 'public'), c.from));
    redirects.find((r) => r.from === c.from)!.note = 'copy';
  }
  writeFileSync(join(dir, 'redirects.json'), JSON.stringify(redirects, null, 2) + '\n');
  writeFileSync(join(dir, 'redirects-stage1-lang.json'), JSON.stringify(merged.lang, null, 2) + '\n');
  console.log(`${site}: ${redirects.length} redirects (+ ${merged.lang.length} temporary language forwards)`);
  for (const r of redirects) console.log(`  ${r.from} → ${r.to}`);
}
