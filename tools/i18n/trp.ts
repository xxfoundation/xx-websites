// The old sites' TranslatePress dictionaries, reduced to translations the new pages can reuse as they are.
import he from 'he';
import { readCache } from '../migrate/cache.ts';
import type { SiteId } from '../migrate/types.ts';
import { localeOf } from '../../packages/design/src/i18n.ts';
import { normalizeKey, type Entry } from './dictionary.ts';
import { encodeLike, encodeRun, placeholderProblems } from './placeholders.ts';
import { parseHtml, trimRun } from './segment.ts';

export interface TpRow {
  original: string;
  translated: string;
  /** 0 untranslated, 1 machine, 2 reviewed by a person. */
  status: number;
  /** 1 when someone merged a block with its inline markup in the TranslatePress editor. */
  block_type: number;
}

const SCRIPTS: Record<string, RegExp> = {
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  ko: /\p{Script=Hangul}/u,
  zh: /\p{Script=Han}/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
};

const plain = (s: string) => he.decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const wordCount = (s: string) => (s ? s.split(' ').length : 0);
/** The numbers in a text, grouping separators ignored, in sorted order (a translation may move them). */
const numbers = (s: string) => (s.match(/\d{1,3}(?:[.,   ]\d{3})+(?!\d)|\d+/g) ?? []).map((n) => n.replace(/\D/g, '')).sort().join(' ');

/** Rows that can't be trusted on the new pages: untranslated, still English, the wrong script, or changed numbers. */
export function isBadRow(row: TpRow, code: string): boolean {
  if (row.status !== 1 && row.status !== 2) return true;
  const original = plain(row.original);
  const translated = plain(row.translated);
  if (!translated) return true;
  if (translated === original && wordCount(original) >= 4) return true;
  const script = SCRIPTS[code];
  if (script && wordCount(original) >= 3 && !script.test(translated)) return true;
  return numbers(original) !== numbers(translated);
}

/** A row in the same key form as a page segment, or null when it can't be matched reliably. */
function rowKey(row: TpRow): { key: string; t: string } | null {
  if (!/<[a-z/!]/i.test(row.original)) return { key: normalizeKey(row.original), t: normalizeKey(row.translated) };
  const original = parseHtml(row.original);
  const trimmed = trimRun(original.childNodes, original);
  const run = trimmed && encodeRun(trimmed.nodes);
  if (!run) return null;
  const translated = parseHtml(row.translated);
  const trimmedT = trimRun(translated.childNodes, translated);
  const t = trimmedT && encodeLike(trimmedT.nodes, run.slots);
  if (!t || placeholderProblems(run.key, t).length) return null;
  return { key: run.key, t };
}

/** Normalized English → best translation: reviewed beats machine, then the most frequent translation. */
export function tpIndex(rows: TpRow[], code: string): Map<string, Entry> {
  const seen = new Map<string, Map<string, { status: number; count: number }>>();
  for (const row of rows) {
    if (isBadRow(row, code)) continue;
    const k = rowKey(row);
    if (!k?.key || !k.t) continue;
    const options = seen.get(k.key) ?? new Map();
    const o = options.get(k.t) ?? { status: 0, count: 0 };
    options.set(k.t, { status: Math.max(o.status, row.status), count: o.count + 1 });
    seen.set(k.key, options);
  }
  const index = new Map<string, Entry>();
  for (const [key, options] of seen) {
    const [t, best] = [...options].sort((a, b) => b[1].status - a[1].status || b[1].count - a[1].count)[0]!;
    index.set(key, { t, src: best.status === 2 ? 'trp-human' : 'trp-machine' });
  }
  return index;
}

/** One site's TranslatePress dictionary for a locale, from the migration cache. */
export function siteTp(site: SiteId, code: string): Map<string, Entry> {
  const rows = readCache(site, `trp_dictionary_en_us_${localeOf(code).tp}`).map((r) => ({
    original: String(r.original ?? ''),
    translated: String(r.translated ?? ''),
    status: Number(r.status),
    block_type: Number(r.block_type),
  }));
  return tpIndex(rows, code);
}
