// Whether a translation can stand in for its English segment: the checks every entry passes, old or new.
import { placeholderProblems } from './placeholders.ts';
import { numbers, plain, SCRIPTS, wordCount } from './text.ts';

const URLS = /https?:\/\/[^\s<>"]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Why a translation can't be used for its key (empty when it can). */
export function translationProblems(key: string, t: string, code: string, keep: string[]): string[] {
  const text = plain(t);
  if (!text) return ['empty'];
  const english = plain(key);
  const problems = placeholderProblems(key, t);
  if (numbers(english) !== numbers(text)) problems.push('numbers differ');
  for (const u of key.match(URLS) ?? []) if (!t.includes(u)) problems.push(`keeps "${u}"`);
  for (const term of keep)
    if (english.toLowerCase().includes(term.toLowerCase()) && !text.toLowerCase().includes(term.toLowerCase())) problems.push(`keeps "${term}"`);
  const script = SCRIPTS[code];
  if (script && wordCount(english) >= 2 && !script.test(text)) problems.push(`no ${code} script`);
  if (text === english && wordCount(english) >= 4) problems.push('still English');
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
