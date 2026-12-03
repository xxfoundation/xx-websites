export type SiteId = 'xxn' | 'xxf';

export type Row = Record<string, string | null>;

export interface SiteInfo {
  id: SiteId;
  /** Site project directory, relative to the repo root. */
  dir: string;
  domain: string;
  /** WordPress table prefix in the dump. */
  prefix: string;
  /** Absolute path of the folder holding files.tar.gz and database.sql.gz. */
  backupDir: string;
  /** Old hosting/staging hostnames whose links mean "this site". */
  stagingHosts: string[];
  postPath(slug: string): string;
}
