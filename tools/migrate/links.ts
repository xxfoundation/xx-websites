import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sanitizeHtml from 'sanitize-html';
import { REPO_ROOT, SITES } from './sites.ts';
import type { SiteId } from './types.ts';

interface BadDestinations {
  hosts: string[];
  urlPrefixes: string[];
  urlContains: string[];
}

const BAD: BadDestinations = JSON.parse(readFileSync(join(REPO_ROOT, 'tools/migrate/data/bad-destinations.json'), 'utf8'));

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, '');

export function isBadDestination(href: string): boolean {
  if (BAD.urlPrefixes.some((p) => href.startsWith(p)) || BAD.urlContains.some((s) => href.includes(s))) return true;
  try {
    const host = bareHost(new URL(href).hostname);
    return BAD.hosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** Rewrite a link from the old site. Returns null when the link must go (its text stays). */
export function rewriteHref(href: string, site: SiteId): string | null {
  // Browsers drop tabs and line breaks anywhere in an address, and spaces or control characters at its ends ("java\tscript:").
  const h = href.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '');
  if (!h) return null;
  // Only web, mail and phone links: any other scheme (javascript:, data:, vbscript:, file:) goes.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(h)?.[1]?.toLowerCase();
  if (scheme && !['http', 'https', 'mailto', 'tel'].includes(scheme)) return null;
  if (/^mailto:/i.test(h)) {
    const domain = (/@([^?&>\s]+)/.exec(h)?.[1] ?? '').toLowerCase();
    return BAD.hosts.some((b) => domain === b || domain.endsWith(`.${b}`)) ? null : h;
  }
  if (h.startsWith('#') || /^tel:/i.test(h)) return h;
  // "//wp-content/..." is a path with a doubled slash, not a protocol-relative URL: a host has a dot.
  if (/^\/\/[^/.]+(\/|$)/.test(h)) return h.replace(/^\/+/, '/');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(h) && !h.startsWith('//')) return h; // already relative
  const absolute = h.startsWith('//') ? `https:${h}` : h;
  if (isBadDestination(absolute)) return null;
  let url: URL;
  try {
    url = new URL(absolute);
  } catch {
    return null;
  }
  const info = SITES[site];
  const host = bareHost(url.hostname);
  const local = `${url.pathname.replace(/^\/{2,}/, '/')}${url.search}${url.hash}`;
  if (host === info.domain || info.stagingHosts.includes(host)) return local;
  const other = SITES[site === 'xxn' ? 'xxf' : 'xxn'];
  if (other.stagingHosts.includes(host)) {
    // Old hosts of the other site: its pages live on its real domain; uploads are shared by both sites.
    return url.pathname.startsWith('/wp-content/uploads/') ? local : `https://${other.domain}${local}`;
  }
  return absolute;
}

const YOUTUBE = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([A-Za-z0-9_-]{6,})/;

export function youtubeId(src: string): string | null {
  return YOUTUBE.exec(src)?.[1] ?? null;
}

const ALLOWED_TAGS = [
  'p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'strong', 'em', 'b', 'i', 'br', 'blockquote', 'code', 'pre', 'img',
  'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span', 'details', 'summary',
];
const MARKER = 'xx-youtube';

/** Sanitize HTML from the old site: allowlisted tags only, links rewritten, YouTube iframes turned into markers. */
export function cleanHtml(html: string, site: SiteId): string {
  const out = sanitizeHtml(html, {
    allowedTags: [...ALLOWED_TAGS, MARKER],
    allowedAttributes: { a: ['href'], img: ['src', 'alt', 'width', 'height'], [MARKER]: ['data-youtube'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href === undefined ? null : rewriteHref(attribs.href, site);
        return href === null ? { tagName: 'span', attribs: {} } : { tagName, attribs: { href } };
      },
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, src: rewriteHref(attribs.src ?? '', site) ?? '' } }),
      div: (tagName, attribs) => {
        const id = attribs['data-youtube'];
        return id && /^[A-Za-z0-9_-]{6,}$/.test(id) ? { tagName: MARKER, attribs: { 'data-youtube': id } } : { tagName, attribs };
      },
      iframe: (tagName, attribs) => {
        const id = youtubeId(attribs.src ?? '');
        return id ? { tagName: MARKER, attribs: { 'data-youtube': id } } : { tagName, attribs };
      },
    },
    exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
  });
  // The old editor left empty bullets behind (<ul><li><ul></ul></li></ul>): a reader sees a bullet with nothing next to it.
  let cleaned = out;
  for (let prev = ''; prev !== cleaned; ) {
    prev = cleaned;
    cleaned = cleaned.replace(/<(ul|ol)>\s*<\/\1>/g, '').replace(/<li>(?:\s|&nbsp;|\u00a0|<br\s*\/?>)*<\/li>/g, '');
  }
  return cleaned.replace(/<xx-youtube data-youtube="([^"]+)"><\/xx-youtube>/g, '<div data-youtube="$1"></div>');
}
