// Plain-text measures shared by the checks on old and new translations.
import he from 'he';

/** The script a translation in these languages must contain. */
export const SCRIPTS: Record<string, RegExp> = {
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  ko: /\p{Script=Hangul}/u,
  zh: /\p{Script=Han}/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
};

/** Text without tags or placeholders, entities decoded, white space collapsed. */
export const plain = (s: string) => he.decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export const wordCount = (s: string) => (s ? s.split(' ').length : 0);

/** The numbers in a text, grouping separators ignored. Ordinals (3rd, 21st) are words, not numbers. */
export const numberList = (s: string) =>
  (s.replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ').match(/\d{1,3}(?:[.,   ]\d{3})+(?!\d)|\d+/g) ?? []).map((n) => n.replace(/\D/g, ''));

/** Every number of the English is in the translation (it may move them, and may add some, such as a month's digit). */
export function numbersKept(english: string, translated: string): boolean {
  const have = numberList(translated);
  for (const n of numberList(english)) {
    const i = have.indexOf(n);
    if (i === -1) return false;
    have.splice(i, 1);
  }
  return true;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text left once names that are never translated, addresses, emails and numbers are taken out. */
export function translatablePart(s: string, keep: string[]): string {
  let rest = s
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' ')
    .replace(/\d[\d.,]*/g, ' ');
  for (const term of [...keep].sort((a, b) => b.length - a.length)) rest = rest.replace(new RegExp(escapeRe(term), 'gi'), ' ');
  return rest.replace(/[^\p{L}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
}
