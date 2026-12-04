// A run of inline content as a translatable string: text stays text, elements become numbered placeholders.
//   <1>…</1>  an inline element with text (link, bold, …): the translation keeps it and may move it
//   <2/>      an element that is not translated (icon, image, code, line break): kept as it is
import type { HTMLElement, Node } from 'node-html-parser';
import { escapeText, isAtom, isComment, isElement, isText } from './html.ts';

/**
 * What a placeholder stands for: the page's own element, read when the translation is put back, so changes made to
 * it in the meantime (a translated alt text) are kept.
 */
export type Slot = { kind: 'pair'; el: HTMLElement } | { kind: 'atom'; node: Node };
export type Slots = Map<number, Slot>;

export class PlaceholderError extends Error {}

const TOKEN = /<(\/?)(\d+)(\/?)>/g;

const hasText = (el: HTMLElement): boolean => el.childNodes.some((c) => (isText(c) ? c.text.trim() !== '' : isElement(c) && !isAtom(c) && hasText(c)));
const openTag = (el: HTMLElement) => `<${el.rawTagName}${el.rawAttrs ? ` ${el.rawAttrs}` : ''}>`;

/** The run's key (decoded text, white space collapsed) and what each placeholder stands for. */
export function encodeRun(nodes: Node[]): { key: string; slots: Slots } | null {
  const slots: Slots = new Map();
  let n = 0;
  const walk = (list: Node[]): string =>
    list
      .map((node) => {
        if (isText(node)) return node.text;
        if (isComment(node) || !isElement(node)) {
          slots.set(++n, { kind: 'atom', node });
          return `<${n}/>`;
        }
        const i = ++n;
        if (isAtom(node) || !hasText(node)) {
          slots.set(i, { kind: 'atom', node });
          return `<${i}/>`;
        }
        slots.set(i, { kind: 'pair', el: node });
        return `<${i}>${walk(node.childNodes)}</${i}>`;
      })
      .join('');
  const key = walk(nodes).replace(/\s+/g, ' ').trim();
  return key ? { key, slots } : null;
}

/** HTML for a translated run. Throws PlaceholderError if a placeholder is unknown, missing, repeated or misnested. */
export function decodeRun(translated: string, slots: Slots): string {
  const out: string[] = [];
  const open: number[] = [];
  const used = new Set<number>();
  let last = 0;
  for (const m of translated.matchAll(TOKEN)) {
    out.push(escapeText(translated.slice(last, m.index)));
    last = m.index + m[0].length;
    const i = Number(m[2]);
    const slot = slots.get(i);
    if (!slot) throw new PlaceholderError(`unknown ${m[0]}`);
    if (m[1]) {
      if (open.pop() !== i || slot.kind !== 'pair') throw new PlaceholderError(`misplaced ${m[0]}`);
      out.push(`</${slot.el.rawTagName}>`);
      continue;
    }
    if (used.has(i)) throw new PlaceholderError(`repeated ${m[0]}`);
    used.add(i);
    if (m[3]) {
      if (slot.kind !== 'atom') throw new PlaceholderError(`${m[0]} should be a pair`);
      out.push(slot.node.toString());
    } else {
      if (slot.kind !== 'pair') throw new PlaceholderError(`${m[0]} should be self-closing`);
      open.push(i);
      out.push(openTag(slot.el));
    }
  }
  out.push(escapeText(translated.slice(last)));
  if (open.length) throw new PlaceholderError(`unclosed <${open.at(-1)}>`);
  const missing = [...slots.keys()].filter((i) => !used.has(i));
  if (missing.length) throw new PlaceholderError(`missing ${missing.map((i) => `<${i}>`).join(' ')}`);
  return out.join('');
}

/** What is wrong with a translation's placeholders compared with its key (empty when nothing is). */
export function placeholderProblems(key: string, translated: string): string[] {
  const tokens = (s: string) => [...s.matchAll(TOKEN)].map((m) => m[0]);
  const want = tokens(key);
  const got = tokens(translated);
  const problems = [
    ...want.filter((t) => !got.includes(t)).map((t) => `missing ${t}`),
    ...got.filter((t) => !want.includes(t)).map((t) => `unexpected ${t}`),
  ];
  const open: string[] = [];
  for (const m of translated.matchAll(TOKEN)) {
    if (m[3]) continue;
    if (!m[1]) open.push(m[2]!);
    else if (open.pop() !== m[2]) problems.push(`misplaced ${m[0]}`);
  }
  if (new Set(got).size !== got.length) problems.push('repeated placeholder');
  return problems;
}


/**
 * A translated run in the same placeholder form as its original: each element is matched to the original's slot
 * with the same tag and attributes. Null when an element has no match (the translation changed the markup).
 */
export function encodeLike(nodes: Node[], slots: Slots): string | null {
  const used = new Set<number>();
  const take = (match: (s: Slot) => boolean) => {
    for (const [i, s] of slots) if (!used.has(i) && match(s)) { used.add(i); return i; }
    return null;
  };
  let ok = true;
  const walk = (list: Node[]): string =>
    list
      .map((node) => {
        if (isText(node)) return node.text;
        const html = node.toString();
        if (!isElement(node) || isAtom(node) || !hasText(node)) {
          const i = take((s) => s.kind === 'atom' && s.node.toString() === html);
          if (i === null) ok = false;
          return i === null ? '' : `<${i}/>`;
        }
        const open = openTag(node);
        const i = take((s) => s.kind === 'pair' && openTag(s.el) === open);
        if (i === null) { ok = false; return ''; }
        return `<${i}>${walk(node.childNodes)}</${i}>`;
      })
      .join('');
  const out = walk(nodes).replace(/\s+/g, ' ').trim();
  return ok ? out : null;
}
