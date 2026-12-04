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

/** The numbers in a text, grouping separators ignored, in sorted order (a translation may move them). */
export const numbers = (s: string) =>
  (s.match(/\d{1,3}(?:[.,   ]\d{3})+(?!\d)|\d+/g) ?? []).map((n) => n.replace(/\D/g, '')).sort().join(' ');
