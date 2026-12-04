// How the translation tools read a built page: which elements are text, which are inline, which are left alone.
import { HTMLElement, NodeType, parse, type Node } from 'node-html-parser';

/** Parse a whole page or a fragment, keeping comments so nothing is lost on the way back out. */
export function parseHtml(html: string): HTMLElement {
  return parse(html, { comment: true, blockTextElements: { script: true, noscript: true, style: true, pre: true } });
}

/** Inline elements whose text is part of the sentence around them: they become paired placeholders. */
const PAIRED = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'button', 'cite', 'data', 'dfn', 'em', 'i', 'label', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);
/** Inline elements that are never translated inside: they become self-closing placeholders. */
/** (Dates are formatted for each language by the localize step, not translated.) */
const ATOMIC = new Set(['time', 'svg', 'img', 'br', 'wbr', 'code', 'kbd', 'samp', 'var', 'input', 'iframe', 'video', 'audio', 'picture', 'canvas', 'math', 'select', 'textarea', 'script', 'style', 'noscript', 'template', 'object', 'embed']);
/** Elements skipped with everything inside them when they stand on their own. */
const SKIPPED_BLOCKS = new Set(['pre', 'script', 'style', 'noscript', 'template', 'head']);

export const tagOf = (el: HTMLElement) => el.rawTagName?.toLowerCase() ?? '';
export const isElement = (n: Node): n is HTMLElement => n.nodeType === NodeType.ELEMENT_NODE;
export const isText = (n: Node) => n.nodeType === NodeType.TEXT_NODE;
export const isComment = (n: Node) => n.nodeType === NodeType.COMMENT_NODE;
export const noTranslate = (el: HTMLElement) => el.getAttribute('translate') === 'no';

const hasBlockInside = (el: HTMLElement): boolean =>
  el.childNodes.some((c) => isElement(c) && (!(PAIRED.has(tagOf(c)) || ATOMIC.has(tagOf(c))) || hasBlockInside(c)));

/** Never translated inside, and part of the sentence around it (an icon, an image, code, a line break). */
export const isAtom = (el: HTMLElement) => ATOMIC.has(tagOf(el)) || (noTranslate(el) && PAIRED.has(tagOf(el)));

/** Part of the run of text around it, as opposed to a block that starts its own. */
export const isInline = (el: HTMLElement) => isAtom(el) || (PAIRED.has(tagOf(el)) && !noTranslate(el) && !hasBlockInside(el));

/** A block skipped with all its content. */
export const isSkippedBlock = (el: HTMLElement) => SKIPPED_BLOCKS.has(tagOf(el)) || (noTranslate(el) && !isInline(el));

export const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * Sets one attribute by editing the element's attribute text, leaving every other attribute exactly as written
 * (the parser's own setAttribute rewrites all of them and drops backslashes).
 */
export function setRawAttribute(el: HTMLElement, name: string, value: string): void {
  const pattern = new RegExp(`(^|\\s)${name}(\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?(?=\\s|$)`, 'i');
  const written = `${name}="${escapeAttr(value)}"`;
  el.rawAttrs = pattern.test(el.rawAttrs) ? el.rawAttrs.replace(pattern, (_m, pre: string) => `${pre}${written}`) : `${el.rawAttrs} ${written}`.trim();
  const cached = el as unknown as { _attrs?: unknown; _rawAttrs?: unknown };
  cached._attrs = undefined;
  cached._rawAttrs = undefined;
}

/** Removes one attribute the same way, leaving the others as written. */
export function removeRawAttribute(el: HTMLElement, name: string): void {
  const pattern = new RegExp(`(^|\\s)${name}(\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?(?=\\s|$)`, 'i');
  el.rawAttrs = el.rawAttrs.replace(pattern, '').replace(/\s{2,}/g, ' ').trim();
  const cached = el as unknown as { _attrs?: unknown; _rawAttrs?: unknown };
  cached._attrs = undefined;
  cached._rawAttrs = undefined;
}
