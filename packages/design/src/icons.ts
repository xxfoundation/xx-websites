/** Names of the inlined Lucide icons in components/Icon.astro. */
export type IconName =
  | 'globe' | 'menu' | 'chevron-down' | 'arrow-right' | 'external-link' | 'search'
  | 'message-circle' | 'twitter' | 'send' | 'youtube' | 'messages-square' | 'mail' | 'hand-coins';

/** The plain line icon for a link to a social or community destination, if it has one. */
export function tileIcon(href: string): IconName | undefined {
  return /discord/.test(href) ? 'message-circle'
    : /twitter\.com|\/\/x\.com/.test(href) ? 'twitter'
    : /\/\/t\.me\//.test(href) ? 'send'
    : /youtube\.com/.test(href) ? 'youtube'
    : /forum\./.test(href) ? 'messages-square'
    : /contact/.test(href) ? 'mail'
    : /grant/.test(href) ? 'hand-coins'
    : undefined;
}
