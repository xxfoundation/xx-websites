/** Content blocks extracted from the old sites (tools/migrate) and rendered by <Blocks>. */
export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string; href?: string | null }
  | { kind: 'text'; html: string }
  | { kind: 'button'; text: string; href: string | null }
  | { kind: 'image'; src: string; alt: string; caption?: string }
  | { kind: 'video'; youtubeId: string }
  | { kind: 'list'; items: { text: string; href: string | null }[] }
  | { kind: 'toggle'; items: { title: string; html: string }[] }
  | { kind: 'card'; title: string; html: string; image?: string; href: string | null }
  | { kind: 'unhandled'; widgetType: string };
