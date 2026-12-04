/**
 * The translated versions of both sites, as the old sites had them: English at the root, each other language under
 * its own folder with the English page slugs.
 */
export interface Locale {
  /** Address folder: /de/… */
  code: string;
  /** <html lang> and hreflang value. */
  lang: string;
  /** Open Graph locale. */
  og: string;
  /** Suffix of the old TranslatePress dictionary name (trp_dictionary_en_us_<tp>). */
  tp: string;
  /** The language's own name, for the language switcher. */
  name: string;
}

export const LOCALES: Locale[] = [
  { code: 'de', lang: 'de', og: 'de_DE', tp: 'de_de', name: 'Deutsch' },
  { code: 'es', lang: 'es', og: 'es_ES', tp: 'es_es', name: 'Español' },
  { code: 'ja', lang: 'ja', og: 'ja_JP', tp: 'ja', name: '日本語' },
  { code: 'ko', lang: 'ko', og: 'ko_KR', tp: 'ko_kr', name: '한국어' },
  { code: 'pt', lang: 'pt-BR', og: 'pt_BR', tp: 'pt_br', name: 'Português' },
  { code: 'ru', lang: 'ru', og: 'ru_RU', tp: 'ru_ru', name: 'Русский' },
  { code: 'tr', lang: 'tr', og: 'tr_TR', tp: 'tr_tr', name: 'Türkçe' },
  { code: 'uk', lang: 'uk', og: 'uk_UA', tp: 'uk', name: 'Українська' },
  { code: 'zh', lang: 'zh-CN', og: 'zh_CN', tp: 'zh_cn', name: '中文' },
];

export const LOCALE_CODES = LOCALES.map((l) => l.code);

export function localeOf(code: string): Locale {
  const locale = LOCALES.find((l) => l.code === code);
  if (!locale) throw new Error(`unknown locale ${code}`);
  return locale;
}

/** A page's address in a locale; null is English. */
export function localePath(code: string | null, path: string): string {
  return code ? `/${code}${path}` : path;
}

/** Splits a locale folder off an address: /de/nodes/ → de + /nodes/. */
export function splitLocale(path: string): { code: string | null; path: string } {
  const m = /^\/([a-z]{2})(\/.*)$/.exec(path);
  if (m && LOCALE_CODES.includes(m[1]!)) return { code: m[1]!, path: m[2]! };
  return { code: null, path };
}
