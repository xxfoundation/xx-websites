import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { SiteId, SiteInfo } from './types.ts';

/** Repo root (xx-websites/). */
export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The WordPress backups live next to the repo, never inside it. */
const BACKUPS = process.env.XX_BACKUPS ?? fileURLToPath(new URL('../../../WordPress/', import.meta.url));

/** xxn-02 was the Strattic site both installs were cloned through; it counts as either site. */
const STRATTIC = ['xxn-02.site.strattic.io', 'xxn-02.preview.strattic.io'];

export const SITES: Record<SiteId, SiteInfo> = {
  xxn: {
    id: 'xxn',
    dir: 'sites/xx-network',
    domain: 'xx.network',
    prefix: 'eRr2v_',
    backupDir: join(BACKUPS, 'xxn'),
    stagingHosts: ['pvrjousb.elementor.cloud', 'dev-xx-network-ca76.site.strattic.io', 'xxnetwork.wpengine.com', 'xxnetworkdev.wpengine.com', ...STRATTIC],
    postPath: (slug) => `/blog/${slug}/`,
  },
  xxf: {
    id: 'xxf',
    dir: 'sites/xxfoundation',
    domain: 'xxfoundation.org',
    prefix: 'eKdPT_',
    backupDir: join(BACKUPS, 'xxf'),
    stagingHosts: ['rqaqashd.elementor.cloud', 'xx-fdn.site.strattic.io', 'xx-fdn.preview.strattic.io', 'xxfoundation.site.strattic.io', ...STRATTIC],
    postPath: (slug) => `/${slug}/`,
  },
};

export function siteArg(argv: string[] = process.argv): SiteId {
  const i = argv.indexOf('--site');
  const v = i >= 0 ? argv[i + 1] : undefined;
  if (v !== 'xxn' && v !== 'xxf') throw new Error('pass --site xxn or --site xxf');
  return v;
}
