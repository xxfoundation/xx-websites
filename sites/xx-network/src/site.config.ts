import type { Block } from '@xx/design/blocks.ts';
import type { SiteConfig } from '@xx/design/config.ts';
import footer from '../migrate/footer.json';
import menus from './data/menus.json';

// Nothing on xx.network led to the blog; Blog goes before Contact Us in the header, as on
// xxfoundation.org, and after Whitepapers in the footer.
const blog = { label: 'Blog', href: '/blog/', children: [] };
const insertAt = <T extends { href: string }>(items: T[], href: string, offset: 0 | 1, item: T): T[] => {
  const i = items.findIndex((x) => x.href === href);
  return i === -1 ? [...items, item] : [...items.slice(0, i + offset), item, ...items.slice(i + offset)];
};

export const site: SiteConfig = {
  id: 'xxn',
  name: 'xx network',
  domain: 'xx.network',
  logo: '/images/xx-network-logo.svg',
  description: 'The xx network. Building a Quantum Resistant Decentralized Mixnet & Blockchain, providing secure, private communication for dApps and businesses.',
  email: 'support@xx.network',
  menus: {
    header: insertAt(menus.header, '/contact-xx-network/', 0, blog),
    footer: insertAt(menus.footer, '/whitepapers/', 1, blog),
  },
  footer: footer.blocks as Block[],
  legal: ['/privacy-policy/', '/terms-of-use/'],
};
