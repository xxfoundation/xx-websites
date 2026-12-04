import type { Block } from '@xx/design/blocks.ts';
import type { SiteConfig } from '@xx/design/config.ts';
import footer from '../migrate/footer.json';
import menus from './data/menus.json';

export const site: SiteConfig = {
  id: 'xxn',
  name: 'xx network',
  domain: 'xx.network',
  logo: '/images/xx-network-logo.svg',
  description: 'The xx network. A Quantum Resistant Decentralized Mixnet & Blockchain, providing secure, private communication for dApps and businesses.',
  email: 'support@xx.network',
  menus,
  footer: footer.blocks as Block[],
};
