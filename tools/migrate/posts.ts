import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';
import TurndownService from 'turndown';
import { readCache } from './cache.ts';
import { loadElementor } from './dump-pages.ts';
import { applyEdits, loadEdits, type Edit } from './edits.ts';
import { blocksFromRenderedHtml, extractBlocks, type Block } from './elementor.ts';
import { readInventory, type InventoryItem } from './inventory.ts';
import { cleanHtml } from './links.ts';
import { REPO_ROOT, SITES, siteArg } from './sites.ts';
import type { SiteId } from './types.ts';

/** Posts that are defunct and go to the stage 3 archive instead of the blog. */
export const ARCHIVED_POSTS: Record<SiteId, string[]> = { xxn: ['crowdswap'], xxf: [] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (text: string, href: string | null) => (href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text));
/**
 * Spaces at the very end of an answer ("whitepaper.&nbsp;") are invisible, but Markdown conversion copies them out
 * after the closing </details>, where they render as a blank line between two disclosures.
 */
const trimEnd = (html: string) => html.replace(/(?:\s|&nbsp;)+((?:<\/p>)?\s*)$/, '$1').trimEnd();

const AUTOP_BLOCK = 'address|article|aside|blockquote|details|div|dl|dd|dt|figure|figcaption|footer|h[1-6]|header|hr|iframe|li|ol|pre|section|table|tbody|thead|tfoot|tr|td|th|ul';
const autopBlockStart = new RegExp(`^</?(?:${AUTOP_BLOCK})[\\s>/]`, 'i');

/**
 * Posts saved in WordPress's classic editor have no <p> tags: WordPress turned blank lines into paragraphs and single
 * line breaks into <br> when it showed them (wpautop). Content from the block editor, or that already has paragraphs,
 * is returned unchanged.
 */
export function autop(html: string): string {
  if (html.includes('<!-- wp:') || /<p[\s>]/i.test(html)) return html;
  return html
    .replace(/\r\n?/g, '\n')
    .replace(new RegExp(`(<(?:${AUTOP_BLOCK})[\\s>/])`, 'gi'), '\n\n$1')
    .replace(new RegExp(`(</(?:${AUTOP_BLOCK})>)`, 'gi'), '$1\n\n')
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => (autopBlockStart.test(chunk) ? chunk : `<p>${chunk.replace(/\n/g, '<br>\n')}</p>`))
    .join('\n');
}

export function blocksToHtml(blocks: Block[], opts: { toggles?: 'headings' | 'details' } = {}): string {
  return blocks
    .map((b) => {
      switch (b.kind) {
        case 'heading': { const l = Math.min(Math.max(b.level, 2), 4); return `<h${l}>${link(b.text, b.href ?? null)}</h${l}>`; }
        case 'text': return b.html;
        case 'button': return `<p>${link(b.text, b.href)}</p>`;
        case 'image': return `<figure><img src="${esc(b.src)}" alt="${esc(b.alt)}">${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
        case 'video': return `<div data-youtube="${esc(b.youtubeId)}"></div>`;
        case 'list': return `<ul>${b.items.map((i) => `<li>${link(i.text, i.href)}</li>`).join('')}</ul>`;
        case 'toggle':
          return opts.toggles === 'details'
            ? b.items.map((i) => `<details><summary>${esc(i.title)}</summary>${trimEnd(i.html)}</details>`).join('')
            : b.items.map((i) => `<h3>${esc(i.title)}</h3>${i.html}`).join('');
        case 'card': return `<h3>${link(b.title, b.href)}</h3>${b.image ? `<p><img src="${esc(b.image)}" alt=""></p>` : ''}${b.html}`;
        case 'unhandled': return '';
      }
    })
    .join('');
}

type MarkerNode = { nodeName: string; isBlock?: boolean; getAttribute?(n: string): string | null };
const youtubeOf = (node: MarkerNode) => (node.nodeName === 'DIV' ? (node.getAttribute?.('data-youtube') ?? null) : null);
const iframe = (id: string) =>
  `\n\n<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube video" loading="lazy" allowfullscreen></iframe>\n\n`;

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  // The YouTube marker is an empty div; Turndown sends empty elements here, not to rules.
  blankReplacement: (_content, node) => {
    const id = youtubeOf(node as unknown as MarkerNode);
    if (id) return iframe(id);
    return (node as unknown as MarkerNode).isBlock ? '\n\n' : '';
  },
});

turndown.keep(['details']);

const iso = (d: string) => `${d.trim().replace(' ', 'T')}Z`;

export function htmlToMarkdown(html: string, site: SiteId): string {
  // Gutenberg leaves <br> at the end of list items and paragraphs; they become blank Markdown lines.
  const tidy = cleanHtml(html, site)
    .replace(/<span>((?:\s|<br\s*\/?>)*)<\/span>/gi, '$1')
    .replace(/(\s*<br\s*\/?>)+\s*(?=<\/(li|p)>)/gi, '');
  return turndown
    .turndown(tidy)
    .split('\n')
    .map((l) => (l.trim() ? l.replace(/\s+$/, (m) => (m === '  ' ? m : '')) : ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The description of a captured page: its meta description, else its Open Graph description. */
export function captureDescription(html: string): string {
  const doc = parse(html);
  const raw =
    doc.querySelector('meta[name="description"]')?.getAttribute('content') ??
    doc.querySelector('meta[property="og:description"]')?.getAttribute('content') ??
    '';
  return raw.replace(/\s*\[(?:…|\.\.\.|&hellip;)\][\s\S]*$/, '').trim();
}

export function postToMarkdown(item: InventoryItem, html: string, site: SiteId, featuredImage?: string): string {
  const fm = [
    `title: ${JSON.stringify(item.title)}`,
    `date: ${iso(item.date)}`,
    `updated: ${iso(item.modified)}`,
    `description: ${JSON.stringify(item.seoDescription)}`,
    ...(item.seoTitle && item.seoTitle !== item.title ? [`seoTitle: ${JSON.stringify(item.seoTitle)}`] : []),
    ...(featuredImage ? [`image: ${featuredImage}`] : []),
    `oldPath: ${item.path}`,
  ];
  return `---\n${fm.join('\n')}\n---\n\n${htmlToMarkdown(html, site)}\n`;
}

interface WaybackPost {
  slug: string;
  file: string;
  title: string;
  date: string;
  updated: string;
  oldPath: string;
}

function featuredImages(site: SiteId): Map<number, string> {
  const meta = readCache(site, 'postmeta', (r) => r.meta_key === '_thumbnail_id' || r.meta_key === '_wp_attached_file');
  const files = new Map(meta.filter((m) => m.meta_key === '_wp_attached_file').map((m) => [m.post_id, m.meta_value ?? '']));
  const out = new Map<number, string>();
  for (const m of meta) {
    if (m.meta_key !== '_thumbnail_id') continue;
    const file = files.get(m.meta_value ?? '');
    if (file) out.set(Number(m.post_id), `/wp-content/uploads/${encodeURI(file)}`);
  }
  return out;
}

/**
 * A post's recorded edits: the post goes in as one text block and every block the edits leave comes back out
 * (an insert adds blocks). An edit that leaves nothing is a mistake, not a reason to fall back to the unedited post.
 */
export function editedPostHtml(path: string, html: string, edits: Edit[]): string {
  const edited = applyEdits(path, [{ kind: 'text', html }], edits);
  if (!edited.length) throw new Error(`edits for ${path} removed the whole post`);
  return blocksToHtml(edited);
}

/**
 * Posts written for the new site, which the WordPress backups don't hold, live in sites/<site>/posts/ and are copied
 * into the blog as they are, after the migrated ones (this step empties the blog folder first). A new post with a
 * migrated post's file name is a mistake, not a replacement.
 */
export function copyNewPosts(from: string, to: string, migrated: string[]): string[] {
  if (!existsSync(from)) return [];
  const taken = new Set(migrated);
  const copied: string[] = [];
  for (const f of readdirSync(from).filter((f) => f.endsWith('.md')).sort()) {
    const slug = f.slice(0, -'.md'.length);
    if (taken.has(slug)) throw new Error(`${join(from, f)} has the same name as a migrated post`);
    copyFileSync(join(from, f), join(to, f));
    copied.push(slug);
  }
  return copied;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = siteArg();
  const dir = join(REPO_ROOT, SITES[site].dir, 'src/content/blog');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.md')) rmSync(join(dir, f));
  const { dataById, ctx, contentById } = loadElementor(site);
  const images = featuredImages(site);
  const edits = loadEdits(site);
  const written: string[] = [];
  const slugs: string[] = [];
  for (const item of readInventory(site).filter((i) => i.type === 'post')) {
    if (ARCHIVED_POSTS[site].includes(item.slug)) continue;
    const data = dataById.get(item.id);
    const html = data ? blocksToHtml(extractBlocks(data, ctx)) : autop(contentById.get(item.id) ?? '');
    writeFileSync(join(dir, `${item.slug}.md`), postToMarkdown(item, editedPostHtml(item.path, html, edits), site, images.get(item.id)));
    written.push(item.slug);
    slugs.push(item.slug);
  }
  const waybackList = join(REPO_ROOT, 'tools/migrate/data', `${site}-wayback-posts.json`);
  let extra: WaybackPost[] = [];
  try { extra = JSON.parse(readFileSync(waybackList, 'utf8')); } catch { /* none for this site */ }
  for (const w of extra) {
    const captured = readFileSync(join(REPO_ROOT, w.file), 'utf8');
    const description = captureDescription(captured);
    const item: InventoryItem = { id: 0, type: 'post', slug: w.slug, path: w.oldPath, title: w.title, date: w.date, modified: w.updated, seoTitle: w.title, seoDescription: description, inSitemap: true };
    writeFileSync(join(dir, `${w.slug}.md`), postToMarkdown(item, blocksToHtml(blocksFromRenderedHtml(captured, site)), site));
    written.push(`${w.slug} (Internet Archive)`);
    slugs.push(w.slug);
  }
  for (const slug of copyNewPosts(join(REPO_ROOT, SITES[site].dir, 'posts'), dir, slugs)) written.push(`${slug} (new)`);
  console.log(`${site}: ${written.length} posts → ${written.join(', ')}`);
}
