// Whether a translation can stand in for its English segment: the checks every entry passes, old or new.
import { placeholderProblems } from './placeholders.ts';
import { numbersKept, plain, SCRIPTS, translatablePart, wordCount } from './text.ts';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The name as a word of its own: no Latin letter right before it, none right after it except a plural s ("Discordia"
 * doesn't keep "Discord", "cMixx" isn't "cMix"). Suffixes after an apostrophe and letters of other scripts are fine.
 */
function hasName(text: string, name: string): boolean {
  return new RegExp(`(?<![A-Za-z])${escapeRe(name)}(?![A-RT-Za-rt-z]|[sS][A-Za-z])`, 'i').test(text);
}

const URLS = /https?:\/\/[^\s<>"]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Why a translation can't be used for its key (empty when it can). */
export function translationProblems(key: string, t: string, code: string, keep: string[]): string[] {
  const text = plain(t);
  if (!text) return ['empty'];
  const english = plain(key);
  const problems = placeholderProblems(key, t);
  if (!numbersKept(english, text)) problems.push('numbers differ');
  for (const u of key.match(URLS) ?? []) if (!t.includes(u)) problems.push(`keeps "${u}"`);
  for (const term of keep) if (hasName(english, term) && !hasName(text, term)) problems.push(`keeps "${term}"`);
  // Words other than names that are never translated: only those need the language's script, or must change.
  const words = wordCount(translatablePart(english, keep));
  const script = SCRIPTS[code];
  if (script && words >= 2 && !script.test(text)) problems.push(`no ${code} script`);
  if (text === english && words >= 4) problems.push('still English');
  // A look-alike letter from another script inside a word (Cyrillic х in "xx") breaks names and search.
  for (const w of text.match(/[\p{L}]+/gu) ?? []) if (/[A-Za-z]/.test(w) && /\p{Script=Cyrillic}/u.test(w)) problems.push(`mixed scripts in "${w}"`);
  return problems;
}

/** Segments with no entry, and entries that fail a check, for one locale. */
export function coverage(keys: string[], dict: Record<string, { t: string }>, code: string, keep: string[]) {
  const missing: string[] = [];
  const invalid: { key: string; problems: string[] }[] = [];
  for (const key of keys) {
    const entry = dict[key];
    if (!entry) { missing.push(key); continue; }
    const problems = translationProblems(key, entry.t, code, keep);
    if (problems.length) invalid.push({ key, problems });
  }
  return { missing, invalid };
}
