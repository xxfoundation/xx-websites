// Writes serve.json for a built site. serve (serve-handler) reads it when the site is hosted.
// Run from a site folder after the build: node ../../tools/hosting/serve-config.ts
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Rewrite {
  source: string;
  destination: string;
}

/** Rules every site needs, whatever its pages. They come first. */
export const baseRewrites: Rewrite[] = [
  // The WordPress feed address. serve drops the trailing slash before matching, so /feed/ matches too.
  { source: '/feed', destination: '/rss.xml' },
  // A PDF address written with a trailing slash still serves the file.
  { source: '/:file([^/]+\\.pdf)', destination: '/:file' },
];

/** Every built page's address without its trailing slash: each folder under dist that holds an index.html. */
export function pagePaths(dist: string): string[] {
  const paths: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = `${prefix}/${entry.name}`;
      if (existsSync(join(dir, entry.name, 'index.html'))) paths.push(path);
      walk(join(dir, entry.name), path);
    }
  };
  walk(dist, '');
  return paths.sort();
}

// Lower-case letters, digits, dots, dashes and underscores only. Anything else could read as a pattern
// in the rule syntax (path-to-regexp and minimatch), so such an address gets no rule.
const PLAIN = /^(\/[a-z0-9][a-z0-9._-]*)+$/;

/**
 * WordPress answered /Nodes/ with the /nodes/ page; serve looks files up by exact name, so on Linux it
 * would 404. Rewrite sources match without regard to case, so one rule per page serves that page for
 * any capitalisation of its address. Lower-case requests take the same rule to the same file.
 */
export function caseRewrites(paths: string[]): Rewrite[] {
  return paths.filter((path) => PLAIN.test(path)).map((path) => ({ source: path, destination: `${path}/index.html` }));
}

export function serveConfig(paths: string[]) {
  return {
    cleanUrls: true,
    trailingSlash: true,
    directoryListing: false,
    rewrites: [...baseRewrites, ...caseRewrites(paths)],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const paths = pagePaths('dist');
  const config = serveConfig(paths);
  writeFileSync('serve.json', `${JSON.stringify(config, null, 2)}\n`);
  const skipped = paths.length - (config.rewrites.length - baseRewrites.length);
  console.log(`serve.json: ${paths.length} pages, ${skipped} without a case rule`);
}
