/**
 * Rehype plugin: Markdown auto-links bare URLs, which can turn a mention of a domain the foundation no
 * longer controls (sale.xx-coin.io, phoenixx.io…) into a link. Such links are unwrapped to their text.
 */
interface Bad { hosts: string[]; urlPrefixes?: string[]; urlContains?: string[] }
type Node = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: Node[]; value?: string };

export function isBadHref(href: string, bad: Bad): boolean {
  if ((bad.urlPrefixes ?? []).some((p) => href.startsWith(p)) || (bad.urlContains ?? []).some((c) => href.includes(c))) return true;
  try {
    const host = new URL(href).hostname.toLowerCase().replace(/^www\./, '');
    return bad.hosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export function rehypeSafeLinks(bad: Bad) {
  return () => (tree: Node) => {
    const walk = (node: Node) => {
      if (!node.children) return;
      node.children = node.children.flatMap((c) =>
        c.type === 'element' && c.tagName === 'a' && typeof c.properties?.href === 'string' && isBadHref(c.properties.href, bad) ? (c.children ?? []) : [c],
      );
      node.children.forEach(walk);
    };
    walk(tree);
  };
}
