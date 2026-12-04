// The translatable pieces of a built page: runs of inline content, and the attributes people read or hear.
import type { HTMLElement, Node } from 'node-html-parser';
import { escapeText, isAtom, isComment, isElement, isInline, isSkippedBlock, isText, noTranslate, parseHtml, setRawAttribute, tagOf } from './html.ts';
import { decodeRun, encodeRun } from './placeholders.ts';

export { parseHtml };

export interface Segment {
  key: string;
  where: 'text' | 'attr';
  set(translated: string): void;
}

const READ_ATTRIBUTES = ['alt', 'title', 'aria-label', 'placeholder'];
const EDGE_SPACE = /^(?:\s|&nbsp;|&#160;|&#xa0;)*/i;
const EDGE_SPACE_END = /(?:\s|&nbsp;|&#160;|&#xa0;)*$/i;

const blank = (n: Node) => isComment(n) || (isText(n) && n.text.trim() === '') || (isElement(n) && isAtom(n));
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * The part of a run that is translated: edges that hold no text are left out, and a run that is one wrapper element
 * is entered. Null when nothing is left.
 */
export function trimRun(nodes: Node[], parent: HTMLElement): { nodes: Node[]; parent: HTMLElement } | null {
  let from = 0;
  let to = nodes.length - 1;
  while (from <= to && blank(nodes[from]!)) from++;
  while (to >= from && blank(nodes[to]!)) to--;
  if (from > to) return null;
  const first = nodes[from]!;
  if (first === nodes[to] && isElement(first) && !isAtom(first)) return trimRun(first.childNodes, first);
  return { nodes: nodes.slice(from, to + 1), parent };
}

function addRun(nodes: Node[], container: HTMLElement, out: Segment[]): void {
  const trimmed = trimRun(nodes, container);
  if (!trimmed) return;
  const { parent } = trimmed;
  const first = trimmed.nodes[0]!;
  const last = trimmed.nodes.at(-1)!;
  const run = encodeRun(trimmed.nodes);
  if (!run) return;
  const lead = isText(first) ? (EDGE_SPACE.exec(first.rawText)?.[0] ?? '') : '';
  const trail = isText(last) ? (EDGE_SPACE_END.exec(last.rawText)?.[0] ?? '') : '';
  out.push({
    key: run.key,
    where: 'text',
    set(translated) {
      const fresh = parseHtml(lead + decodeRun(translated, run.slots) + trail).childNodes;
      const i = parent.childNodes.indexOf(first);
      const j = parent.childNodes.indexOf(last);
      for (const node of fresh) node.parentNode = parent;
      parent.childNodes.splice(i, j - i + 1, ...fresh);
    },
  });
}

function walk(el: HTMLElement, out: Segment[]): void {
  let run: Node[] = [];
  for (const child of el.childNodes) {
    if (isElement(child) && !isInline(child)) {
      addRun(run, el, out);
      run = [];
      if (!isSkippedBlock(child)) walk(child, out);
    } else {
      run.push(child);
    }
  }
  addRun(run, el, out);
}

function attributeSegment(el: HTMLElement, name: string, suffix = ''): Segment | null {
  const value = el.getAttribute(name);
  if (!value?.trim()) return null;
  const key = collapse(suffix && value.endsWith(suffix) ? value.slice(0, -suffix.length) : value);
  const kept = suffix && value.endsWith(suffix) ? suffix : '';
  return { key, where: 'attr', set: (t) => setRawAttribute(el, name, t + kept) };
}

function headSegments(head: HTMLElement, siteName: string, out: Segment[]): void {
  const suffix = siteName ? ` | ${siteName}` : '';
  for (const el of head.childNodes) {
    if (!isElement(el)) continue;
    const tag = tagOf(el);
    let seg: Segment | null = null;
    if (tag === 'title') {
      const text = el.text;
      const kept = suffix && text.endsWith(suffix) ? suffix : '';
      const key = collapse(kept ? text.slice(0, -kept.length) : text);
      if (key) seg = { key, where: 'attr', set: (t) => el.set_content(escapeText(t + kept)) };
    } else if (tag === 'meta') {
      const which = el.getAttribute('name') ?? el.getAttribute('property');
      if (which === 'description' || which === 'og:description') seg = attributeSegment(el, 'content');
      if (which === 'og:title') seg = attributeSegment(el, 'content', suffix);
    } else if (tag === 'link' && el.getAttribute('rel') === 'alternate' && el.getAttribute('type') === 'application/rss+xml') {
      seg = attributeSegment(el, 'title');
    }
    if (seg) out.push(seg);
  }
}

function attributeSegments(el: HTMLElement, out: Segment[]): void {
  for (const child of el.childNodes) {
    if (!isElement(child) || noTranslate(child) || ['svg', 'script', 'style', 'template', 'head'].includes(tagOf(child))) continue;
    for (const name of READ_ATTRIBUTES) {
      const seg = attributeSegment(child, name);
      if (seg) out.push(seg);
    }
    attributeSegments(child, out);
  }
}

/** Every translatable piece of a page, head first, then attributes, then text, each in document order. */
export function segmentsOf(doc: HTMLElement, siteName: string): Segment[] {
  const out: Segment[] = [];
  const head = doc.querySelector('head');
  if (head) headSegments(head, siteName, out);
  const body = doc.querySelector('body') ?? doc;
  attributeSegments(body, out);
  walk(body, out);
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * False when nothing would be left to translate: product names, numbers, addresses, emails, placeholders only; a
 * leftover WordPress shortcode; or a segment kept exactly as written (a postal address).
 */
export function needsTranslation(key: string, keep: string[], asIs: string[] = []): boolean {
  if (asIs.includes(key) || /^\[[a-z][\w-]*(?:\s[^\]]*)?\]$/i.test(key)) return false;
  let s = key
    .replace(/<\/?\d+\/?>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' ')
    .replace(/\b[\w-]+(?:\.[a-z]{2,})+\b\/?/gi, ' ');
  for (const term of [...keep].sort((a, b) => b.length - a.length)) s = s.replace(new RegExp(escapeRe(term), 'gi'), ' ');
  return /\p{L}/u.test(s);
}
