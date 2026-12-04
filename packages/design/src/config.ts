import type { Block } from './blocks.ts';

export interface MenuItem {
  label: string;
  href: string;
  children: MenuItem[];
}

export interface SiteConfig {
  id: 'xxn' | 'xxf';
  name: string;
  domain: string;
  /** Logo path in the site's public folder. */
  logo: string;
  /** Default meta description when a page has none and no opening text. */
  description: string;
  email: string;
  menus: { header: MenuItem[]; footer: MenuItem[] };
  /** The old footer template's content (legal disclaimer, links). */
  footer: Block[];
  /** Legal pages: their translated copies say the English version governs. */
  legal?: string[];
}
