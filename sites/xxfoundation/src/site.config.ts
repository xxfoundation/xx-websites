import type { Block } from '@xx/design/blocks.ts';
import type { SiteConfig } from '@xx/design/config.ts';
import footer from '../migrate/footer.json';
import menus from './data/menus.json';

export const site: SiteConfig = {
  id: 'xxf',
  name: 'xx Foundation',
  domain: 'xxfoundation.org',
  logo: '/images/xx-foundation-logo.svg',
  description: 'The xx Foundation is dedicated to building a Web3 ecosystem that prioritizes privacy, security and transparency.',
  email: 'support@xx.network',
  menus: {
    // The archived team directory left the header with three links; Blog and Contact are added.
    header: [...menus.header, { label: 'Blog', href: '/blog/', children: [] }, { label: 'Contact', href: '/contact/', children: [] }],
    footer: menus.footer,
  },
  footer: footer.blocks as Block[],
  legal: ['/privacy-policy/', '/terms-of-use/', '/privategrity-corporation-privacy-policy/', '/privategrity-corporation-terms-of-use/'],
};
