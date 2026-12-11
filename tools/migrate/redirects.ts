import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve as resolvePath, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCache } from './cache.ts';
import { readInventory } from './inventory.ts';
import { rewriteHref } from './links.ts';
import { splitLocale } from '../../packages/design/src/i18n.ts';
import { blogPaths, currentPaths, droppedPaths, LANGS, localizedPaths, newPostPaths } from './paths.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { Row, SiteId } from './types.ts';

export { blogPaths, currentPaths, droppedPaths, LANGS };

export interface Redirect {
  from: string;
  to: string;
  note?: string;
}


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

type Pages = { domain: string; paths: Set<string> };

/**
 * A redirect target in a language: a page with a translation (on this site, or on the sister site by its full
 * address) moves to the language's folder, keeping its #section. Anything else stays as it is.
 */
export function localizeTarget(to: string, code: string, own: Set<string>, sister: Pages): string {
  const full = /^https?:\/\/([^/?#]+)(\/[^?#]*)?(.*)$/i.exec(to);
  if (full) {
    const [, host, path = '/', rest = ''] = full;
    if (host!.replace(/^www\./, '') !== sister.domain || splitLocale(path).code || !sister.paths.has(path)) return to;
    return `https://${host}/${code}${path}${rest}`;
  }
  const local = /^(\/[^?#]*)(.*)$/.exec(to);
  if (!local || splitLocale(local[1]!).code || !own.has(local[1]!)) return to;
  return `/${code}${local[1]}${local[2]}`;
}

/** A dropped page's language addresses go to the translation of wherever the page went. */
export function languageRedirects(built: Redirect[], dropped: string[], own: Set<string>, sister: Pages): Redirect[] {
  const to = new Map(built.map((r) => [r.from, r.to]));
  return dropped
    .filter((p) => to.has(p))
    .flatMap((p) => LANGS.map((code) => ({ from: `/${code}${p}`, to: localizeTarget(to.get(p)!, code, own, sister), note: 'lang' })));
}

/**
 * Old rules for language addresses keep their own source but go to the translation of their target; a rule whose
 * source is now a translated page is dropped (the page wins), and so is a generated language redirect a rule claims.
 */
export function mergeLang(built: Redirect[], lang: Redirect[], own: Set<string>, sister: Pages): { redirects: Redirect[]; lang: Redirect[] } {
  const translated = (from: string) => {
    const { code, path } = splitLocale(from);
    return code !== null && own.has(path);
  };
  const redirects = built
    .filter((r) => !translated(r.from))
    .map((r) => {
      const { code } = splitLocale(r.from);
      return code ? { ...r, to: localizeTarget(r.to, code, own, sister) } : r;
    });
  const taken = new Set(redirects.map((r) => r.from));
  return { redirects, lang: lang.filter((r) => !taken.has(r.from) && !translated(r.from)) };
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
  const sisterSite: SiteId = site === 'xxn' ? 'xxf' : 'xxn';
  const own = new Set(localizedPaths(site));
  const sister = { domain: SITES[sisterSite].domain, paths: new Set(localizedPaths(sisterSite)) };
  const lang = languageRedirects(built, droppedPaths(site), own, sister);
  const posts = readInventory(site).filter((i) => i.type === 'post');
  const oldSlugs = readCache(site, 'postmeta', (r) => r.meta_key === '_wp_old_slug');
  const newPosts = new Set(newPostPaths(site));
  const migratedPosts = blogPaths(site).filter((p) => !newPosts.has(p));
  const aliases = [...postAliases(site, migratedPosts), ...oldSlugAliases(site, posts, oldSlugs, new Set(blogPaths(site)))];
  const merged = mergeLang([...built, ...aliases.filter((a, i) => !taken.has(a.from) && aliases.findIndex((b) => b.from === a.from) === i)], lang, own, sister);
  const redirects = merged.redirects;
  for (const c of fileCopies(redirects)) {
    copyFileSync(publicPath(join(dir, 'public'), c.to), publicPath(join(dir, 'public'), c.from));
    redirects.find((r) => r.from === c.from)!.note = 'copy';
  }
  writeFileSync(join(dir, 'redirects.json'), JSON.stringify(redirects, null, 2) + '\n');
  writeFileSync(join(dir, 'redirects-lang.json'), JSON.stringify(merged.lang, null, 2) + '\n');
  rmSync(join(dir, 'redirects-stage1-lang.json'), { force: true });
  console.log(`${site}: ${redirects.length} redirects (+ ${merged.lang.length} language addresses of dropped pages)`);
  for (const r of redirects) console.log(`  ${r.from} → ${r.to}`);
}
