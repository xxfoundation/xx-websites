import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, type HTMLElement } from 'node-html-parser';
import { plainText, type Block } from './elementor.ts';
import type { InventoryItem } from './inventory.ts';
import { REPO_ROOT, SITES } from './sites.ts';
import type { SiteId } from './types.ts';

/**
 * A recorded change to migrated content. `path` is a page path, a post's old path,
 * `footer`, or `*` (everywhere). Every edit carries the decision it implements.
 * `seo` sets a page's or post's title for search results and its description, which come
 * from the old site's SEO settings rather than its content (see applySeoEdits).
 */
export type Edit = { path: string; why: string } & (
  | { find: string; replace: string }
  | { remove: string }
  | { heading: string; level: 1 | 2 | 3 | 4 | 5 | 6 }
  | { after: string; insert: Block[] }
  | { linkText: string; href: string }
  | { html: string }
  | { htmlFile: string }
  | { seo: { title?: string; description?: string } }
);

const level = (tag: string) => Number(tag.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6;

/** New page content written as HTML → blocks (headings separate, everything else as text). */
export function htmlToBlocks(html: string): Block[] {
  const out: Block[] = [];
  for (const node of parse(html).childNodes) {
    if (!('tagName' in node)) {
      const t = node.text.trim();
      if (t) out.push({ kind: 'text', html: `<p>${t}</p>` });
      continue;
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) out.push({ kind: 'heading', level: level(tag), text: plainText(el.innerHTML) });
    else out.push({ kind: 'text', html: el.outerHTML });
  }
  return out;
}

const STRING_KEYS = new Set(['text', 'html', 'title', 'href']);

function replaceDeep<T>(value: T, find: string, replace: string): { value: T; hits: number } {
  let hits = 0;
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === 'string') {
      if (key && STRING_KEYS.has(key) && v.includes(find)) {
        hits += v.split(find).length - 1;
        return v.split(find).join(replace);
      }
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  const out = walk(value) as T;
  return { value: out, hits };
}

export function applyEdits(path: string, blocks: Block[], edits: Edit[]): Block[] {
  let out = blocks;
  for (const e of edits) {
    if (e.path !== path && e.path !== '*') continue;
    const strict = e.path !== '*';
    if ('find' in e) {
      const r = replaceDeep(out, e.find, e.replace);
      if (strict && !r.hits) throw new Error(`edit for ${path} not found: "${e.find}" (${e.why})`);
      out = r.value;
    } else if ('remove' in e) {
      const kept = out.filter((b) => !JSON.stringify(b).includes(e.remove));
      if (strict && kept.length === out.length) throw new Error(`edit for ${path} not found: remove "${e.remove}" (${e.why})`);
      out = kept;
    } else if ('insert' in e) {
      const at = out.findIndex((b) => JSON.stringify(b).includes(e.after));
      if (at === -1) { if (strict) throw new Error(`edit for ${path} not found: insert after "${e.after}" (${e.why})`); continue; }
      out = [...out.slice(0, at + 1), ...e.insert, ...out.slice(at + 1)];
    } else if ('linkText' in e) {
      if (strict && !out.some((b) => b.kind === 'button' && b.text === e.linkText)) throw new Error(`edit for ${path} not found: button "${e.linkText}" (${e.why})`);
      out = out.map((b) => (b.kind === 'button' && b.text === e.linkText ? { ...b, href: e.href } : b));
    } else if ('heading' in e) {
      if (strict && !out.some((b) => b.kind === 'heading' && b.text === e.heading)) throw new Error(`edit for ${path} not found: heading "${e.heading}" (${e.why})`);
      out = out.map((b) => (b.kind === 'heading' && b.text === e.heading ? { ...b, level: e.level } : b));
    } else if ('html' in e) {
      out = htmlToBlocks(e.html);
    }
  }
  return out;
}

/**
 * Recorded `seo` edits, applied to the inventory so every generated page and post uses them.
 * An edit for a path that isn't in the inventory is an error, as with applyEdits.
 */
export function applySeoEdits(items: InventoryItem[], edits: Edit[]): InventoryItem[] {
  const out = items.map((i) => ({ ...i }));
  for (const e of edits) {
    if (!('seo' in e)) continue;
    const item = out.find((i) => i.path === e.path);
    if (!item) throw new Error(`SEO edit for ${e.path} not found (${e.why})`);
    if (e.seo.title !== undefined) item.seoTitle = e.seo.title;
    if (e.seo.description !== undefined) item.seoDescription = e.seo.description;
  }
  return out;
}

/** The site's recorded edits, with `htmlFile` entries loaded from disk. */
export function loadEdits(site: SiteId): Edit[] {
  const dir = join(REPO_ROOT, SITES[site].dir, 'migrate');
  const file = join(dir, 'text-edits.json');
  if (!existsSync(file)) return [];
  const edits = JSON.parse(readFileSync(file, 'utf8')) as Edit[];
  return edits.map((e) => ('htmlFile' in e ? { path: e.path, why: e.why, html: readFileSync(join(dir, e.htmlFile), 'utf8') } : e));
}
