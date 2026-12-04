/** Layout decisions for designed pages, kept out of the components so they can be tested. */
import type { Block } from './blocks.ts';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Text of a piece of HTML: tags dropped, entities decoded (Astro escapes it again where it is shown). */
export const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (NAMED[e.toLowerCase()] ?? m))
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

/** How much readable text a block adds to the page (toggles count their titles only: the rest is folded away). */
export function textLength(b: Block): number {
  switch (b.kind) {
    case 'heading': return b.text.length;
    case 'text': return plain(b.html).length;
    case 'button': return b.text.length;
    case 'list': return b.items.reduce((n, i) => n + i.text.length, 0);
    case 'toggle': return b.items.reduce((n, i) => n + i.title.length, 0);
    case 'card': return b.title.length + plain(b.html).length;
    default: return 0;
  }
}

export const isSubheading = (b: Block | undefined): boolean => b?.kind === 'heading' && b.level >= 3;

/**
 * A short line in capitals on its own ("READ THE xxMPC WHITEPAPER") labelled the links under it in the old layout.
 * Returns its inner HTML when it is one, so it can be styled as a label with the words unchanged.
 */
export function labelHtml(b: Block): string | undefined {
  if (b.kind !== 'text') return undefined;
  const m = /^<p>([^<]*)<\/p>$/.exec(b.html.trim());
  if (!m) return undefined;
  const t = plain(m[1]);
  const letters = t.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '');
  return t.length <= 60 && t.includes(' ') && letters.length >= 6 && upper.length / letters.length >= 0.85 ? m[1] : undefined;
}

/** A card with a link and nothing to say beyond its name (social links, repositories). */
export const isLinkOnlyCard = (c: Extract<Block, { kind: 'card' }> & { linkText?: string }): boolean =>
  !!c.href && !c.linkText && plain(c.html) === '';

export type Piece = { kind: 'block'; block: Block } | { kind: 'features'; items: Block[][] };

const FEATURE_BODY = new Set<Block['kind']>(['text', 'list', 'button', 'toggle']);

/**
 * Runs of three or more short items, each a subheading with a little text under it, become columns
 * (Blockchain's consensus features, Welcome's "Develop on xxDK / xx blockchain / Node Runner").
 */
export function findFeatures(blocks: Block[], maxChars = 450): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < blocks.length) {
    const items: Block[][] = [];
    let j = i;
    while (isSubheading(blocks[j])) {
      let k = j + 1;
      while (k < blocks.length && FEATURE_BODY.has(blocks[k].kind)) k++;
      const item = blocks.slice(j, k);
      if (item.length < 2 || item.slice(1).reduce((n, b) => n + textLength(b), 0) > maxChars) break;
      items.push(item);
      j = k;
    }
    if (items.length >= 3) {
      // Buttons that close only the last item were the section's call to action, not that item's.
      const endsWithButton = (it: Block[]) => it.at(-1)!.kind === 'button';
      const last = items.at(-1)!;
      let trailing: Block[] = [];
      if (endsWithButton(last) && !items.slice(0, -1).every(endsWithButton)) {
        let cut = last.length;
        while (last[cut - 1].kind === 'button') cut--;
        trailing = last.slice(cut);
        items[items.length - 1] = last.slice(0, cut);
      }
      out.push({ kind: 'features', items });
      for (const b of trailing) out.push({ kind: 'block', block: b });
      i = j;
    } else {
      out.push({ kind: 'block', block: blocks[i] });
      i++;
    }
  }
  return out;
}

/**
 * A video placed twice on a page is shown once: the later copy, which in the old layouts sat beside the text it
 * goes with (Mission's video beside "Our Mission"), not on its own above it.
 */
export function withoutRepeatedVideos(blocks: Block[]): Block[] {
  const last = new Map<string, number>();
  blocks.forEach((b, i) => { if (b.kind === 'video') last.set(b.youtubeId, i); });
  return blocks.filter((b, i) => b.kind !== 'video' || last.get(b.youtubeId) === i);
}

/** Short, plain sections keep their title in a side column; anything longer puts the title on top. */
export function isShortSection(title: string | undefined, blocks: Block[], maxChars = 600): boolean {
  return (title?.length ?? 0) <= 60 && !blocks.some(isSubheading) && blocks.reduce((n, b) => n + textLength(b), 0) <= maxChars;
}
