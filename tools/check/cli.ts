import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Redirect } from '../migrate/redirects.ts';
import { REPO_ROOT, SITES } from '../migrate/sites.ts';
import type { SiteId } from '../migrate/types.ts';

export const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

export const siteDir = (site: SiteId) => join(REPO_ROOT, SITES[site].dir);

export function redirectLists(site: SiteId): Redirect[] {
  const read = (f: string): Redirect[] => (existsSync(join(siteDir(site), f)) ? JSON.parse(readFileSync(join(siteDir(site), f), 'utf8')) : []);
  return [...read('redirects.json'), ...read('redirects-stage1-lang.json')];
}

/** Run async jobs with a small concurrency limit. */
export async function pool<T>(items: T[], size: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await job(items[next++]);
  }));
}
