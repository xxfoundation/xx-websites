import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Block } from './elementor.ts';
import { REPO_ROOT, SITES } from './sites.ts';
import type { SiteId } from './types.ts';

/**
 * Recorded page merges (migrate/page-merges.json), applied after every page is extracted and edited:
 * - a whole page joins another, before one of its headings (Home, Mission and Welcome become one page);
 * - named disclosures move to another page, right after a named disclosure (Home's questions go to the FAQ).
 * The source page's own dump is left as it was; the page list decides whether it is still built.
 */
export type Merge = { into: string; from: string; why: string } & ({ before: string } | { items: string[]; after: string });

type Toggle = Extract<Block, { kind: 'toggle' }>;

export function applyMerges(pages: Map<string, Block[]>, merges: Merge[]): Map<string, Block[]> {
  const out = new Map([...pages].map(([k, v]) => [k, [...v]]));
  const page = (path: string, why: string) => {
    const blocks = out.get(path);
    if (!blocks) throw new Error(`merge: no page ${path} (${why})`);
    return blocks;
  };
  for (const m of merges) {
    const into = page(m.into, m.why);
    const from = page(m.from, m.why);
    if ('before' in m) {
      const at = into.findIndex((b) => b.kind === 'heading' && b.text === m.before);
      if (at === -1) throw new Error(`merge: no heading "${m.before}" on ${m.into} (${m.why})`);
      into.splice(at, 0, ...from);
      continue;
    }
    const moved: Toggle['items'] = [];
    for (const title of m.items) {
      const i = from.findIndex((b) => b.kind === 'toggle' && b.items.some((x) => x.title === title));
      if (i === -1) throw new Error(`merge: no disclosure "${title}" on ${m.from} (${m.why})`);
      const t = from[i] as Toggle;
      moved.push(t.items.find((x) => x.title === title)!);
      const left = t.items.filter((x) => x.title !== title);
      if (left.length) from[i] = { ...t, items: left };
      else from.splice(i, 1);
    }
    const j = into.findIndex((b) => b.kind === 'toggle' && b.items.some((x) => x.title === m.after));
    if (j === -1) throw new Error(`merge: no disclosure "${m.after}" on ${m.into} (${m.why})`);
    const t = into[j] as Toggle;
    const k = t.items.findIndex((x) => x.title === m.after);
    into[j] = { ...t, items: [...t.items.slice(0, k + 1), ...moved, ...t.items.slice(k + 1)] };
  }
  return out;
}

export function loadMerges(site: SiteId): Merge[] {
  const file = join(REPO_ROOT, SITES[site].dir, 'migrate/page-merges.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}
