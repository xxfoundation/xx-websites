import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'node-html-parser';
import type { Block } from '../migrate/elementor.ts';
import { isBadDestination } from '../migrate/links.ts';

export interface Finding {
  file: string;
  href: string;
}

export function htmlFiles(dist: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) out.push(p);
    }
  };
  walk(dist);
  return out;
}

const isExternal = (u: string) => /^(https?:)?\/\//i.test(u);

/** Does an internal address resolve to a file in dist? (`/a/` → a/index.html, `/x.png` → x.png) */
export function resolvesInDist(dist: string, href: string): boolean {
  let path = href.split(/[?#]/)[0];
  try { path = decodeURI(path); } catch { /* keep */ }
  const rel = path.replace(/^\/+/, '');
  const candidates = path.endsWith('/') ? [join(rel, 'index.html')] : [rel, join(rel, 'index.html')];
  return candidates.some((c) => existsSync(join(dist, c)) && statSync(join(dist, c)).isFile());
}

function refs(html: string): { tag: string; attr: string; value: string; rel: string }[] {
  const doc = parse(html);
  const out: { tag: string; attr: string; value: string; rel: string }[] = [];
  for (const el of doc.querySelectorAll('a[href], link[href], img[src], script[src], iframe[src], source[src], video[src]')) {
    const attr = el.hasAttribute('href') ? 'href' : 'src';
    out.push({ tag: el.tagName.toLowerCase(), attr, value: el.getAttribute(attr) ?? '', rel: (el.getAttribute('rel') ?? '').toLowerCase() });
  }
  return out;
}

/** <link> elements that make the browser fetch something (not canonical/alternate). */
const LOADING_REL = /stylesheet|preload|modulepreload|icon|manifest|mask-icon/;

export function findBrokenInternal(dist: string): Finding[] {
  const out: Finding[] = [];
  for (const f of htmlFiles(dist)) {
    for (const r of refs(readFileSync(f, 'utf8'))) {
      const v = r.value.trim();
      if (!v.startsWith('/') || v.startsWith('//')) continue;
      if (!resolvesInDist(dist, v)) out.push({ file: relative(dist, f), href: v });
    }
  }
  return out;
}

export function findBadDestinations(dist: string): Finding[] {
  const out: Finding[] = [];
  for (const f of htmlFiles(dist)) {
    for (const r of refs(readFileSync(f, 'utf8'))) if (isExternal(r.value) && isBadDestination(r.value)) out.push({ file: relative(dist, f), href: r.value });
  }
  return out;
}

/** Third-party requests on page load: scripts or stylesheets from other origins, iframes other than YouTube's privacy domain. */
export function findForeignAssets(dist: string): Finding[] {
  const out: Finding[] = [];
  for (const f of htmlFiles(dist)) {
    for (const r of refs(readFileSync(f, 'utf8'))) {
      if (!isExternal(r.value)) continue;
      const loads = r.tag === 'script' || (r.tag === 'link' && LOADING_REL.test(r.rel)) || r.tag === 'img' || r.tag === 'iframe' || r.tag === 'source' || r.tag === 'video';
      if (!loads) continue;
      if (r.tag === 'iframe' && /^https:\/\/www\.youtube-nocookie\.com\/embed\//.test(r.value)) continue;
      out.push({ file: relative(dist, f), href: r.value });
    }
  }
  return out;
}

export function externalDomains(dist: string): string[] {
  const hosts = new Set<string>();
  for (const f of htmlFiles(dist)) {
    for (const r of refs(readFileSync(f, 'utf8'))) {
      if (!isExternal(r.value)) continue;
      try { hosts.add(new URL(r.value.startsWith('//') ? `https:${r.value}` : r.value).hostname.toLowerCase()); } catch { /* ignore */ }
    }
  }
  return [...hosts].sort();
}

export function refreshTarget(html: string): string | null {
  const m = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["']\s*\d+\s*;\s*url=([^"']+)["']/i.exec(html);
  return m ? m[1].trim() : null;
}

const BLOCK_TAG = /<(\/?)(p|div|li|ul|ol|h[1-6]|br|tr|td|th|table|thead|tbody|section|article|header|footer|nav|main|blockquote|figure|figcaption|details|summary|pre|hr)\b/gi;

/** Visible text with a space between block elements (not inline ones), entities decoded, whitespace collapsed. */
export function normText(html: string): string {
  return parse(html.replace(BLOCK_TAG, ' <$1$2')).text.replace(/\s+/g, ' ').trim();
}

function blockTexts(b: Block): string[] {
  const chunks = (html: string): string[] => {
    const doc = parse(html);
    const parts = doc.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, figcaption').map((e) => normText(e.innerHTML));
    const leaves = parts.length ? parts : [normText(html)];
    return leaves.filter(Boolean);
  };
  switch (b.kind) {
    case 'heading': return [b.text.replace(/\s+/g, ' ').trim()];
    case 'text': return chunks(b.html);
    case 'button': return [b.text];
    case 'list': return b.items.map((i) => i.text);
    case 'toggle': return b.items.flatMap((i) => [i.title, ...chunks(i.html)]);
    case 'card': return [b.title, ...chunks(b.html)];
    default: return [];
  }
}

/** Text from the old page that the built page doesn't contain (approved exceptions excluded). */
export function parityMisses(blocks: Block[], html: string, exceptions: { text: string }[]): string[] {
  // Letter case is ignored: a heading dropped as a duplicate of the page title may differ only in case.
  const page = normText(html).toLowerCase();
  const skip = new Set(exceptions.map((e) => e.text.replace(/\s+/g, ' ').trim()));
  const out: string[] = [];
  for (const b of blocks) {
    for (const t of blockTexts(b)) {
      const text = t.replace(/\s+/g, ' ').trim();
      if (text && !skip.has(text) && !page.includes(text.toLowerCase())) out.push(text);
    }
  }
  return out;
}

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']);
export function registrableDomain(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  if (parts.length > 2 && parts.at(-1)!.length === 2 && SECOND_LEVEL.has(parts.at(-2)!)) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

export function whoisCreated(text: string): string | null {
  const registrar = /Creation Date:\s*(\d{4}-\d{2}-\d{2})/i.exec(text) ?? /Registered on:?\s*(\d{4}-\d{2}-\d{2})/i.exec(text);
  if (registrar) return registrar[1];
  const created = [...text.matchAll(/^created:\s*(\d{4}-\d{2}-\d{2})/gim)];
  return created.length ? created.at(-1)![1] : null;
}
