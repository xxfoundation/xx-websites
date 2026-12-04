import type { SiteConfig } from './config.ts';

/** "<title> | <site>"; the site name alone on the home page; titles that already name the site stay as they are. */
export function pageTitle(title: string, site: SiteConfig, path?: string): string {
  if (path === '/') return site.name;
  if (title.toLowerCase().includes(site.name.toLowerCase())) return title;
  return `${title} | ${site.name}`;
}

export function canonical(path: string, site: SiteConfig): string {
  return `https://${site.domain}${path}`;
}

/** The page's own description, else its opening text cut at a word boundary (≤155 characters plus "…"). */
export function metaDescription(description: string, fallbackText: string, max = 155): string {
  if (description.trim()) return description.trim();
  const text = fallbackText.replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '')}…`;
}
