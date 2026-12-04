// One built English page as the same page in another language: text from the dictionary, the language's own
// addresses for links to translated pages, dates written its way. Layout and section anchors stay as they are.
import type { HTMLElement } from 'node-html-parser';
import { type Locale, splitLocale } from '../../packages/design/src/i18n.ts';
import type { Dictionary } from './dictionary.ts';
import { escapeText, removeRawAttribute, setRawAttribute } from './html.ts';
import { PlaceholderError } from './placeholders.ts';
import { needsTranslation, parseHtml, segmentsOf } from './segment.ts';

export interface LocalizeContext {
  locale: Locale;
  /** This site's domain, e.g. xx.network. */
  domain: string;
  siteName: string;
  /** English addresses on this site that have a copy in every locale. */
  own: Set<string>;
  /** The same for the other site, whose pages this site links to with full addresses. */
  sister: { domain: string; paths: Set<string> };
  dict: Dictionary;
  /** Names never translated (glossary). */
  keep: string[];
  /** Segments kept exactly as written (glossary). */
  asIs?: string[];
}

/** A link's address in the locale: only pages that have a translation move; files, other pages and anchors elsewhere stay. */
export function localizeHref(href: string, code: string, domain: string, own: Set<string>, sister: LocalizeContext['sister']): string {
  const isOwnRoot = href.startsWith('/') && !href.startsWith('//');
  // In-page anchors, query-only and relative links stay as written: they already resolve within this page's folder.
  if (!isOwnRoot && !/^https?:\/\//i.test(href)) return href;
  let url: URL;
  try {
    url = new URL(href, `https://${domain}`);
  } catch {
    return href;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return href;
  const host = url.hostname.replace(/^www\./, '');
  const pages = host === domain ? own : host === sister.domain ? sister.paths : null;
  if (!pages || splitLocale(url.pathname).code || !pages.has(url.pathname)) return href;
  const localized = `/${code}${url.pathname}${url.search}${url.hash}`;
  return isOwnRoot ? localized : `${url.protocol}//${url.host}${localized}`;
}

const attr = (doc: HTMLElement, selector: string) => doc.querySelector(selector);

export function localizePage(html: string, path: string, ctx: LocalizeContext): { html: string; missing: string[] } {
  const { locale, domain } = ctx;
  const doc = parseHtml(html);
  const missing = new Set<string>();

  const dateFormat = new Intl.DateTimeFormat(locale.lang, { dateStyle: 'long', timeZone: 'UTC' });
  for (const time of doc.querySelectorAll('time[datetime]')) {
    const when = new Date(time.getAttribute('datetime') ?? '');
    if (!Number.isNaN(when.getTime())) time.set_content(escapeText(dateFormat.format(when)));
  }

  for (const segment of segmentsOf(doc, ctx.siteName)) {
    if (!needsTranslation(segment.key, ctx.keep, ctx.asIs)) continue;
    const entry = ctx.dict[segment.key];
    if (!entry) { missing.add(segment.key); continue; }
    try {
      segment.set(entry.t);
    } catch (e) {
      if (!(e instanceof PlaceholderError)) throw e;
      missing.add(segment.key);
    }
  }

  for (const a of doc.querySelectorAll('a[href]')) {
    if (a.hasAttribute('hreflang')) continue;
    const href = a.getAttribute('href') ?? '';
    const localized = localizeHref(href, locale.code, domain, ctx.own, ctx.sister);
    if (localized !== href) setRawAttribute(a, 'href', localized);
  }

  const url = `https://${domain}/${locale.code}${path}`;
  const root = doc.querySelector('html');
  if (root) setRawAttribute(root, 'lang', locale.lang);
  const canonical = attr(doc, 'link[rel="canonical"]');
  if (canonical) setRawAttribute(canonical, 'href', url);
  const ogUrl = attr(doc, 'meta[property="og:url"]');
  if (ogUrl) setRawAttribute(ogUrl, 'content', url);
  const ogLocale = attr(doc, 'meta[property="og:locale"]');
  if (ogLocale) setRawAttribute(ogLocale, 'content', locale.og);

  // Notes meant only for translated copies (e.g. that the English version of a legal page governs).
  for (const note of doc.querySelectorAll('[data-translation-note]')) removeRawAttribute(note, 'hidden');

  for (const a of doc.querySelectorAll('a[hreflang]')) {
    if (a.getAttribute('hreflang') === locale.lang) setRawAttribute(a, 'aria-current', 'page');
    else if (a.hasAttribute('aria-current')) removeRawAttribute(a, 'aria-current');
  }

  return { html: doc.toString(), missing: [...missing] };
}
