import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cacheDir } from './cache.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

const UPLOADS = 'files/wp-content/uploads/';
const ALLOWED_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'pdf', 'mp4', 'webm', 'zip']);
/** What a downloadable ZIP may contain (the media kit: logos and a style guide). */
const ZIP_CONTENT_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'pdf', 'ai', 'eps']);
const MAX_BYTES = 50 * 1024 * 1024; // GitHub warns above 50 MB

/** `x-1030x135.png` → `x.png`, `photo-scaled.jpg` → `photo.jpg`. */
export function originalOf(uploadPath: string): string {
  return uploadPath.replace(/-(?:\d+x\d+|scaled)(\.[A-Za-z0-9]+)$/, '$1');
}

export function isAllowedMedia(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').includes('..')) return false;
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase();
  return !!ext && ALLOWED_EXT.has(ext);
}

export function zipIsSafe(entries: string[]): boolean {
  return entries.every((e) => {
    if (e.split('/').includes('..') || e.startsWith('/')) return false;
    if (e.endsWith('/') || e.startsWith('__MACOSX/') || e.endsWith('.DS_Store')) return true;
    const ext = /\.([A-Za-z0-9]+)$/.exec(e)?.[1]?.toLowerCase();
    return !!ext && ZIP_CONTENT_EXT.has(ext);
  });
}

export function svgIsSafe(svg: string): boolean {
  if (/<script|<foreignObject|javascript:/i.test(svg)) return false;
  if (/\son[a-z]+\s*=/i.test(svg)) return false;
  for (const m of svg.matchAll(/\s(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) if (!m[1].startsWith('#')) return false;
  return true;
}

const indexes = new WeakMap<string[], { exact: Set<string>; lower: Map<string, string> }>();
function indexOf(listing: string[]) {
  let idx = indexes.get(listing);
  if (!idx) {
    const lower = new Map<string, string>();
    for (const p of listing) if (!lower.has(p.toLowerCase())) lower.set(p.toLowerCase(), p);
    idx = { exact: new Set(listing), lower };
    indexes.set(listing, idx);
  }
  return idx;
}

export function resolveCase(path: string, listing: string[]): string | null {
  const idx = indexOf(listing);
  if (idx.exact.has(path)) return path;
  return idx.lower.get(path.toLowerCase()) ?? null;
}

/** The file to serve for a reference: the exact one (any case), else its original. */
export function resolveRef(path: string, listing: string[]): string | null {
  return resolveCase(path, listing) ?? resolveCase(originalOf(path), listing);
}

export function uploadUrl(path: string): string {
  return `/wp-content/uploads/${encodeURI(path)}`;
}

/** Upload paths (decoded) referenced from HTML, Markdown or JSON text. */
export function collectUploadRefs(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\/wp-content\/uploads\/([^"'\s)<>?#\\]+)/g)) {
    let p = m[1];
    try { p = decodeURI(p); } catch { /* keep as written */ }
    out.add(p);
  }
  return out;
}

function listing(site: SiteId): string[] {
  const file = join(cacheDir(site), 'uploads-list.txt');
  if (!existsSync(file)) {
    const r = spawnSync('tar', ['-tzf', join(SITES[site].backupDir, 'files.tar.gz')], { maxBuffer: 1 << 28, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`tar listing failed: ${r.stderr}`);
    const paths = r.stdout.split('\n').filter((l) => l.startsWith(UPLOADS) && !l.endsWith('/')).map((l) => l.slice(UPLOADS.length));
    mkdirSync(cacheDir(site), { recursive: true });
    writeFileSync(file, paths.join('\n'));
  }
  return readFileSync(file, 'utf8').split('\n').filter(Boolean);
}

function contentFiles(site: SiteId): string[] {
  const dir = join(REPO_ROOT, SITES[site].dir);
  const files: string[] = [];
  const add = (d: string, ext: string) => existsSync(d) && readdirSync(d).filter((f) => f.endsWith(ext)).forEach((f) => files.push(join(d, f)));
  add(join(dir, 'migrate/pages'), '.json');
  add(join(dir, 'src/content/blog'), '.md');
  add(join(dir, 'src/content/pages'), '.md');
  for (const f of ['migrate/footer.json', 'src/data/menus.json']) if (existsSync(join(dir, f))) files.push(join(dir, f));
  return files;
}

function extract(site: SiteId, tarSite: SiteId, paths: string[], into: string): void {
  if (!paths.length) return;
  const list = join(cacheDir(site), `extract-from-${tarSite}.txt`);
  writeFileSync(list, paths.map((p) => UPLOADS + p).join('\n') + '\n');
  mkdirSync(into, { recursive: true });
  const r = spawnSync('tar', ['-xzf', join(SITES[tarSite].backupDir, 'files.tar.gz'), '-C', into, '-T', list], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tar extract failed: ${r.stderr}`);
}

const FAVICONS = ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'safari-pinned-tab.svg'];
const SITE_NAMES: Record<SiteId, string> = { xxn: 'xx network', xxf: 'xx Foundation' };

/** The old sites' favicons, plus a fresh web manifest (the old one had empty names). */
function copyFavicons(site: SiteId): string[] {
  const work = join(cacheDir(site), 'favicons');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const r = spawnSync('tar', ['-xzf', join(SITES[site].backupDir, 'files.tar.gz'), '-C', work, ...FAVICONS.map((f) => `files/${f}`)], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`favicon extract failed: ${r.stderr}`);
  const pub = join(REPO_ROOT, SITES[site].dir, 'public');
  const copied: string[] = [];
  for (const f of FAVICONS) {
    const src = join(work, 'files', f);
    if (f.endsWith('.svg') && !svgIsSafe(readFileSync(src, 'utf8'))) continue;
    copyFileSync(src, join(pub, f));
    copied.push(f);
  }
  const manifest = {
    name: SITE_NAMES[site],
    short_name: SITE_NAMES[site],
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    theme_color: '#ffffff',
    background_color: '#ffffff',
    display: 'standalone',
  };
  writeFileSync(join(pub, 'site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
  return [...copied, 'site.webmanifest'];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const other: SiteId = site === 'xxn' ? 'xxf' : 'xxn';
  const own = listing(site);
  const theirs = listing(other);
  const refs = new Set<string>();
  for (const f of contentFiles(site)) for (const r of collectUploadRefs(readFileSync(f, 'utf8'))) refs.add(r);

  const plan: { ref: string; from: SiteId; file: string }[] = [];
  const refused: string[] = [];
  const unresolved: string[] = [];
  for (const ref of refs) {
    if (!isAllowedMedia(ref)) { refused.push(`${ref} (type or path not allowed)`); continue; }
    const mine = resolveRef(ref, own);
    const yours = mine ? null : resolveRef(ref, theirs);
    if (mine) plan.push({ ref, from: site, file: mine });
    else if (yours) plan.push({ ref, from: other, file: yours });
    else unresolved.push(ref);
  }
  const lowerRefs = new Map<string, string>();
  for (const p of plan) {
    const prev = lowerRefs.get(p.ref.toLowerCase());
    if (prev && prev !== p.ref) throw new Error(`two references differ only by case: ${prev} / ${p.ref}`);
    lowerRefs.set(p.ref.toLowerCase(), p.ref);
  }

  const work = join(cacheDir(site), 'media');
  rmSync(work, { recursive: true, force: true });
  for (const from of [site, other] as SiteId[]) extract(site, from, [...new Set(plan.filter((p) => p.from === from).map((p) => p.file))], join(work, from));

  const out = join(REPO_ROOT, SITES[site].dir, 'public/wp-content/uploads');
  rmSync(out, { recursive: true, force: true });
  let bytes = 0;
  const tooBig: string[] = [];
  for (const p of plan) {
    const src = join(work, p.from, UPLOADS, p.file);
    const size = statSync(src).size;
    if (size > MAX_BYTES) { tooBig.push(`${p.ref} (${(size / 1048576).toFixed(1)} MB)`); continue; }
    if (p.ref.toLowerCase().endsWith('.svg') && !svgIsSafe(readFileSync(src, 'utf8'))) { refused.push(`${p.ref} (SVG with script or external reference)`); continue; }
    if (p.ref.toLowerCase().endsWith('.zip')) {
      const z = spawnSync('zipinfo', ['-1', src], { encoding: 'utf8' });
      if (z.status !== 0 || !zipIsSafe(z.stdout.split('\n').filter(Boolean))) { refused.push(`${p.ref} (ZIP holding files other than documents and images)`); continue; }
    }
    const dest = join(out, p.ref);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    bytes += size;
  }
  const favicons = copyFavicons(site);
  console.log(`${site}: favicons → ${favicons.join(', ')}`);
  const fromOther = plan.filter((p) => p.from === other).length;
  const renamed = plan.filter((p) => p.file !== p.ref).length;
  console.log(`${site}: ${refs.size} referenced uploads → ${plan.length - tooBig.length} copied (${(bytes / 1048576).toFixed(1)} MB; ${fromOther} from the other site's archive; ${renamed} served from a differently-named file)`);
  if (refused.length) console.log(`${site}: refused:\n  ${refused.join('\n  ')}`);
  if (tooBig.length) console.log(`${site}: over 50 MB (not copied):\n  ${tooBig.join('\n  ')}`);
  if (unresolved.length) console.log(`${site}: NOT FOUND in either archive:\n  ${unresolved.join('\n  ')}`);
  if (unresolved.length || tooBig.length) process.exitCode = 1;
}
