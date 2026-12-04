import { parse, type HTMLElement } from 'node-html-parser';
import { cleanHtml, rewriteHref, youtubeId } from './links.ts';
import type { SiteId } from './types.ts';

export interface ElementorNode {
  id: string;
  elType: string;
  widgetType?: string;
  settings: Record<string, unknown>;
  elements: ElementorNode[];
}

import type { Block } from '../../packages/design/src/blocks.ts';

export type { Block };

export interface ExtractContext {
  site: SiteId;
  resolveTemplate(id: string): ElementorNode[] | undefined;
  /** Premium Addons carousels name their slide templates by title. */
  resolveTemplateByTitle?(title: string): ElementorNode[] | undefined;
}

/** Widgets that carry no text worth keeping (decoration, dynamic lists, theme parts). */
const SKIPPED = new Set([
  'lottie', 'divider', 'spacer', 'menu-anchor', 'icon', 'social-icons', 'nav-menu', 'search-form', 'posts',
  'archive-posts', 'form', 'countdown', 'counter', 'post-info',
]);

type Settings = Record<string, unknown>;

/** Elementor's stock "Choose your video" placeholder, left in place on a few pages. */
const ELEMENTOR_PLACEHOLDER_VIDEO = 'XHOmBV4js_E';

/** A clickable column's content as one linked card: first heading (or text) as title, the rest as body. */
export function blocksToCard(blocks: Block[], href: string | null): Block | null {
  // A single card widget without a link of its own takes the column's link.
  if (blocks.length === 1 && blocks[0].kind === 'card') return blocks[0].href ? blocks[0] : { ...blocks[0], href };
  // Only card-sized content becomes a card; a whole section that happens to be clickable keeps its blocks.
  const images = blocks.filter((b) => b.kind === 'image').length;
  const words = blocks.filter((b) => b.kind === 'heading' || b.kind === 'text').length;
  const other = blocks.some((b) => !['heading', 'text', 'image'].includes(b.kind));
  if (images > 1 || words > 4 || other) return null;
  let title = '';
  let image: string | undefined;
  const body: string[] = [];
  for (const b of blocks) {
    if (b.kind === 'heading' && !title) title = b.text;
    else if (b.kind === 'text' && !title) title = plainText(b.html);
    else if (b.kind === 'text') body.push(b.html);
    else if (b.kind === 'image' && !image) image = b.src;
    else if (b.kind === 'heading') body.push(`<p>${escapeHtml(b.text)}</p>`); // plain text: decoded entities must not become tags
  }
  if (!title) return null;
  return { kind: 'card', title, html: body.join(''), ...(image ? { image } : {}), href };
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Settings => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Settings) : {});
const arr = (v: unknown): Settings[] => (Array.isArray(v) ? (v as Settings[]) : []);

/** The old layout's decoration (background details, side art, link icons): not carried, like the Lottie animations. */
export function isDecorative(src: string): boolean {
  const name = (src.split('?')[0].split('/').pop() ?? '').toLowerCase();
  if (/logo/.test(name) && /white/.test(name)) return true; // made for the old dark backgrounds: invisible on the new light pages
  return /(^|[-_])(bg|detail|pattern|dots|line|lines)([-_@.]|$)|side-image|^icon-/.test(name);
}

/** Plain text of a fragment: tags removed, entities decoded, whitespace collapsed. */
export function plainText(html: string): string {
  return parse(html.replace(/<br\s*\/?>/gi, ' ')).text.replace(/\s+/g, ' ').trim();
}

const level = (tag: unknown): 1 | 2 | 3 | 4 | 5 | 6 => {
  const n = Number(/^h([1-6])$/.exec(str(tag))?.[1] ?? 2);
  return n as 1 | 2 | 3 | 4 | 5 | 6;
};

const href = (link: unknown, site: SiteId): string | null => {
  const url = str(obj(link).url);
  return url ? rewriteHref(url, site) : null;
};

const asHtml = (text: string, site: SiteId): string => cleanHtml(/^\s*</.test(text) ? text : `<p>${text}</p>`, site);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function findYoutube(settings: Settings): string | null {
  for (const [key, value] of Object.entries(settings)) {
    const v = str(value);
    if (!v) continue;
    const fromUrl = youtubeId(v);
    if (fromUrl) return fromUrl;
    if (/youtube_id$|video_id$/.test(key) && /^[A-Za-z0-9_-]{6,}$/.test(v)) return v;
  }
  return null;
}

function widgetBlocks(node: ElementorNode, ctx: ExtractContext): Block[] {
  const s = node.settings ?? {};
  const type = node.widgetType ?? '';
  const site = ctx.site;
  if (SKIPPED.has(type) || type.startsWith('theme-')) return [];
  switch (type) {
    case 'heading': {
      const text = plainText(str(s.title));
      if (!text) return [];
      const link = href(s.link, site);
      if (['p', 'div', 'span'].includes(str(s.header_size))) {
        // Shown as a paragraph on the old site; its link sat on the coloured <span> ("please <span>email us.</span>").
        const parts = /^([\s\S]*?)<span[^>]*>([\s\S]*?)<\/span>([\s\S]*)$/.exec(str(s.title));
        const a = (t: string) => (link ? `<a href="${escapeHtml(link)}">${escapeHtml(t)}</a>` : escapeHtml(t));
        const after = plainText(parts?.[3] ?? '');
        const html = parts && link
          ? [escapeHtml(plainText(parts[1])), a(plainText(parts[2]))].filter(Boolean).join(' ') + (after && !/^[.,;:!?)]/.test(after) ? ' ' : '') + escapeHtml(after)
          : a(text);
        return [{ kind: 'text', html: cleanHtml(`<p>${html}</p>`, site) }];
      }
      return [{ kind: 'heading', level: level(s.header_size), text, ...(link ? { href: link } : {}) }];
    }
    case 'animated-headline': {
      const middle = str(s.highlighted_text) || str(s.rotating_text).split('\n')[0];
      const text = plainText([str(s.before_text), middle, str(s.after_text)].join(' '));
      return text ? [{ kind: 'heading', level: level(s.tag), text }] : [];
    }
    case 'premium-addon-dual-header': {
      const text = plainText(`${str(s.premium_dual_header_first_header_text)} ${str(s.premium_dual_header_second_header_text)}`);
      return text ? [{ kind: 'heading', level: level(s.premium_dual_header_first_header_tag), text }] : [];
    }
    case 'text-editor':
    case 'html': {
      const html = cleanHtml(str(type === 'html' ? s.html : s.editor), site).trim();
      if (/^\[[^\]]*\]$/.test(plainText(html))) return []; // only a shortcode: renders nothing without WordPress
      return plainText(html) || html.includes('data-youtube') ? [{ kind: 'text', html }] : [];
    }
    case 'shortcode': {
      const raw = str(s.shortcode).trim();
      if (/^\[[^\]]*\]$/.test(raw)) return []; // a bare shortcode renders nothing without WordPress
      const html = cleanHtml(raw, site).trim();
      return plainText(html) ? [{ kind: 'text', html }] : [];
    }
    case 'code-highlight': {
      const code = str(s.code);
      return code ? [{ kind: 'text', html: `<pre><code>${escapeHtml(code)}</code></pre>` }] : [];
    }
    case 'button':
    case 'premium-addon-button':
    case 'premium-addon-image-button': {
      const text = plainText(str(s.text) || str(s.premium_button_text) || str(s.premium_image_button_text));
      const link = s.link ?? s.premium_button_link ?? s.premium_image_button_link;
      return text ? [{ kind: 'button', text, href: href(link, site) }] : [];
    }
    case 'image': {
      const image = obj(s.image);
      const src = rewriteHref(str(image.url), site);
      if (!src || isDecorative(src)) return [];
      const caption = plainText(str(s.caption));
      return [{ kind: 'image', src, alt: str(image.alt), ...(caption ? { caption } : {}) }];
    }
    case 'video':
    case 'premium-addon-video-box': {
      const id = findYoutube(s);
      return id && id !== ELEMENTOR_PLACEHOLDER_VIDEO ? [{ kind: 'video', youtubeId: id }] : [];
    }
    case 'icon-list': {
      const items = arr(s.icon_list)
        .map((i) => ({ text: plainText(str(i.text)), href: href(i.link, site) }))
        .filter((i) => i.text);
      return items.length ? [{ kind: 'list', items }] : [];
    }
    case 'toggle':
    case 'accordion': {
      const items = arr(s.tabs).map((t) => ({ title: plainText(str(t.tab_title)), html: asHtml(str(t.tab_content), site) }));
      return items.length ? [{ kind: 'toggle', items }] : [];
    }
    case 'image-box':
    case 'icon-box': {
      const title = plainText(str(s.title_text));
      const description = str(s.description_text);
      const rawImage = rewriteHref(str(obj(s.image).url), site);
      const image = rawImage && !isDecorative(rawImage) ? rawImage : null;
      if (!title && !description) return [];
      return [{ kind: 'card', title, html: description ? asHtml(description, site) : '', ...(image ? { image } : {}), href: href(s.link, site) }];
    }
    case 'media-carousel':
    case 'image-carousel': {
      const urls = type === 'media-carousel' ? arr(s.slides).map((sl) => str(obj(sl.image).url)) : arr(s.carousel).map((c) => str(c.url));
      return urls
        .map((u) => rewriteHref(u, site))
        .filter((u): u is string => !!u && !isDecorative(u))
        .map((src) => ({ kind: 'image' as const, src, alt: '' }));
    }
    case 'premium-addon-modal-box': {
      const title = plainText(str(s.premium_modal_box_title));
      const content = str(s.premium_modal_box_content);
      return title || content ? [{ kind: 'toggle', items: [{ title, html: content ? asHtml(content, site) : '' }] }] : [];
    }
    case 'premium-carousel-widget': {
      const ids = arr(s.premium_carousel_slider_content).map((c) => str(c.premium_carousel_slider_content));
      const titles = arr(s.premium_carousel_templates_repeater).map((c) => str(c.premium_carousel_repeater_item));
      return [
        ...ids.flatMap((id) => extractBlocks(ctx.resolveTemplate(id) ?? [], ctx)),
        ...titles.flatMap((t) => extractBlocks(ctx.resolveTemplateByTitle?.(t) ?? [], ctx)),
      ];
    }
    case 'template': {
      return extractBlocks(ctx.resolveTemplate(str(s.template_id)) ?? [], ctx);
    }
    default:
      return [{ kind: 'unhandled', widgetType: type }];
  }
}

const hasClass = (node: ElementorNode, cls: string) => str(node.settings?.css_classes).split(/\s+/).includes(cls);

/**
 * The old home pages showed ONE of several hero variants at random (`js-randomize-hero` holding
 * `js-hero-option` sections). Keep the first variant and every non-variant child.
 */
function randomizedHeroFirst(node: ElementorNode): ElementorNode[] {
  const children = node.elements ?? [];
  if (!hasClass(node, 'js-randomize-hero')) return children;
  let kept = false;
  const prune = (nodes: ElementorNode[]): ElementorNode[] =>
    nodes.flatMap((c) => {
      if (hasClass(c, 'js-hero-option')) {
        if (kept) return [];
        kept = true;
        return [c];
      }
      return [{ ...c, elements: prune(c.elements ?? []) }];
    });
  return prune(children);
}

/** Walk an Elementor tree in document order and return its content blocks. */
export function extractBlocks(nodes: ElementorNode[], ctx: ExtractContext): Block[] {
  const out: Block[] = [];
  for (const node of nodes) {
    // Elements hidden on desktop are the mobile copies of desktop content.
    if (node.settings?.hide_desktop) continue;
    if (node.elType === 'widget') { out.push(...widgetBlocks(node, ctx)); continue; }
    const inner = extractBlocks(randomizedHeroFirst(node), ctx);
    const link = str(obj(node.settings?.column_link).url);
    const href = link ? rewriteHref(link, ctx.site) : null;
    const card = link ? blocksToCard(inner, href) : null;
    if (card) out.push(card);
    else if (link && inner.length === 1 && inner[0].kind === 'list') {
      // A clickable column around a list ("Whitepaper: Network"): its unlinked items take the column's link.
      out.push({ ...inner[0], items: inner[0].items.map((i) => ({ ...i, href: i.href ?? href })) });
    } else out.push(...inner);
  }
  return out;
}

const RENDERED = ['heading', 'text-editor', 'theme-post-content', 'image', 'button'];

/** Blocks from Elementor-rendered HTML (Internet Archive captures). */
export function blocksFromRenderedHtml(html: string, site: SiteId): Block[] {
  const out: Block[] = [];
  const walk = (el: HTMLElement, out: Block[], inClickable = false) => {
    for (const child of el.childNodes) {
      if (!('classList' in child)) continue;
      const e = child as HTMLElement;
      const clickable = !inClickable ? e.getAttribute('data-column-clickable') : null;
      if (clickable) {
        const inner: Block[] = [];
        walk(e, inner, true);
        const card = blocksToCard(inner, rewriteHref(clickable, site));
        if (card) out.push(card);
        else out.push(...inner);
        continue;
      }
      const kind = RENDERED.find((k) => e.classList.contains(`elementor-widget-${k}`));
      if (!kind) { walk(e, out, inClickable); continue; }
      const inner = e.querySelector('.elementor-widget-container') ?? e;
      if (kind === 'heading') {
        const h = inner.querySelector('h1, h2, h3, h4, h5, h6');
        const text = h ? plainText(h.innerHTML) : '';
        if (h && text) out.push({ kind: 'heading', level: level(h.tagName.toLowerCase()), text });
      } else if (kind === 'image') {
        const img = inner.querySelector('img');
        const src = img ? rewriteHref(img.getAttribute('src') ?? '', site) : null;
        if (img && src && !isDecorative(src)) out.push({ kind: 'image', src, alt: img.getAttribute('alt') ?? '' });
      } else if (kind === 'button') {
        const a = inner.querySelector('a');
        const text = a ? plainText(a.innerHTML) : '';
        if (a && text) out.push({ kind: 'button', text, href: rewriteHref(a.getAttribute('href') ?? '', site) });
      } else {
        const body = cleanHtml(inner.innerHTML, site).trim();
        if (plainText(body)) out.push({ kind: 'text', html: body });
      }
    }
  };
  const doc = parse(html);
  // Read the page body only: Elementor renders the site header and footer as their own templates.
  const body = ['wp-page', 'wp-post', 'single-post', 'single-page', 'single']
    .map((t) => doc.querySelector(`[data-elementor-type="${t}"]`))
    .find((el): el is HTMLElement => !!el);
  walk(body ?? doc, out);
  return out;
}

/** A page body saved without Elementor (post_content). Bare shortcodes render nothing without WordPress. */
export function postContentBlocks(html: string, site: SiteId): Block[] {
  const clean = cleanHtml(html, site).trim();
  const text = plainText(clean);
  if (!text || /^(\s*\[[^\]]*\]\s*)+$/.test(text)) return [];
  return [{ kind: 'text', html: clean }];
}
