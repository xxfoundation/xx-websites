import { readFileSync } from 'node:fs';
import { blocksFromRenderedHtml, blocksToCard, extractBlocks, isDecorative, postContentBlocks, type ElementorNode } from './elementor.ts';

const sample = JSON.parse(readFileSync(new URL('./fixtures/elementor-sample.json', import.meta.url), 'utf8')) as ElementorNode[];
const templates: Record<string, ElementorNode[]> = {
  '99': [{ id: 't1', elType: 'widget', widgetType: 'heading', settings: { title: 'From template' }, elements: [] }],
};
const ctx = { site: 'xxn' as const, resolveTemplate: (id: string) => templates[id] };
const widget = (widgetType: string, settings: Record<string, unknown>): ElementorNode[] => [
  { id: 'x', elType: 'widget', widgetType, settings, elements: [] },
];

test('walks the tree in order, resolves templates, skips decoration, reports unknown widgets', () => {
  expect(extractBlocks(sample, ctx)).toEqual([
    { kind: 'heading', level: 3, text: 'Hello' },
    { kind: 'text', html: '<p>Hi <a href="/nodes/">nodes</a></p>' },
    { kind: 'heading', level: 2, text: 'From template' },
    { kind: 'unhandled', widgetType: 'premium-foo' },
  ]);
});

test('buttons, lists, toggles, cards and videos', () => {
  expect(extractBlocks(widget('button', { text: 'Run a node', link: { url: 'https://xx.network/nodes/' } }), ctx)).toEqual([
    { kind: 'button', text: 'Run a node', href: '/nodes/' },
  ]);
  expect(extractBlocks(widget('icon-list', { icon_list: [{ text: 'A', link: { url: '' } }, { text: 'B', link: { url: 'https://phoenixx.io' } }] }), ctx)).toEqual([
    { kind: 'list', items: [{ text: 'A', href: null }, { text: 'B', href: null }] },
  ]);
  expect(extractBlocks(widget('toggle', { tabs: [{ tab_title: 'Q', tab_content: '<p>A</p>' }] }), ctx)).toEqual([
    { kind: 'toggle', items: [{ title: 'Q', html: '<p>A</p>' }] },
  ]);
  expect(extractBlocks(widget('image-box', { title_text: 'T', description_text: 'D', image: { url: 'https://xx.network/wp-content/uploads/a.png' }, link: { url: '' } }), ctx)).toEqual([
    { kind: 'card', title: 'T', html: '<p>D</p>', image: '/wp-content/uploads/a.png', href: null },
  ]);
  expect(extractBlocks(widget('video', { youtube_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }), ctx)).toEqual([
    { kind: 'video', youtubeId: 'dQw4w9WgXcQ' },
  ]);
});

test('heading text loses inline tags', () => {
  expect(extractBlocks(widget('heading', { title: 'Quantum<br> <span>secure</span>', header_size: 'h1' }), ctx)).toEqual([
    { kind: 'heading', level: 1, text: 'Quantum secure' },
  ]);
});

test('rendered Elementor HTML from the Internet Archive', () => {
  expect(
    blocksFromRenderedHtml(
      '<div class="elementor-widget-heading"><h2 class="elementor-heading-title">T</h2></div><div class="elementor-widget-text-editor"><p>B</p></div>',
      'xxn',
    ),
  ).toEqual([
    { kind: 'heading', level: 2, text: 'T' },
    { kind: 'text', html: '<p>B</p>' },
  ]);
});

test('a randomized hero keeps only its first variant', () => {
  const hero: ElementorNode[] = [
    {
      id: 'r', elType: 'section', settings: { css_classes: 'js-randomize-hero' }, elements: [
        { id: 'o1', elType: 'section', settings: { css_classes: 'js-hero-option hide-on-load' }, elements: widget('heading', { title: 'One' }) },
        { id: 'o2', elType: 'section', settings: { css_classes: 'js-hero-option hide-on-load' }, elements: widget('heading', { title: 'Two' }) },
      ],
    },
  ];
  expect(extractBlocks(hero, ctx)).toEqual([{ kind: 'heading', level: 2, text: 'One' }]);
});

test('a modal box becomes a toggle with its title and content', () => {
  expect(extractBlocks(widget('premium-addon-modal-box', { premium_modal_box_title: 'Status', premium_modal_box_content: '<p>Paper accepted.</p>', premium_modal_box_button_text: '+ Read More' }), ctx)).toEqual([
    { kind: 'toggle', items: [{ title: 'Status', html: '<p>Paper accepted.</p>' }] },
  ]);
});

test('hero variants nested inside a column are pruned too', () => {
  const hero: ElementorNode[] = [
    {
      id: 'r', elType: 'section', settings: { css_classes: 'js-randomize-hero' }, elements: [
        {
          id: 'c', elType: 'column', settings: {}, elements: [
            { id: 'o1', elType: 'section', settings: { css_classes: 'js-hero-option hide-on-load' }, elements: widget('heading', { title: 'One' }) },
            { id: 'o2', elType: 'section', settings: { css_classes: 'js-hero-option' }, elements: widget('heading', { title: 'Two' }) },
          ],
        },
      ],
    },
  ];
  expect(extractBlocks(hero, ctx)).toEqual([{ kind: 'heading', level: 2, text: 'One' }]);
});

test('rendered pages are read from the page body, not the site header or footer', () => {
  const html =
    '<div data-elementor-type="header"><div class="elementor-widget-heading"><h2>Menu</h2></div></div>' +
    '<div data-elementor-type="wp-page"><div class="elementor-widget-heading"><h1>Whitepapers</h1></div></div>' +
    '<div data-elementor-type="footer"><div class="elementor-widget-text-editor"><p>© xx</p></div></div>';
  expect(blocksFromRenderedHtml(html, 'xxn')).toEqual([{ kind: 'heading', level: 1, text: 'Whitepapers' }]);
});

test('a rendered single post is read from its single-post template', () => {
  const html =
    '<div data-elementor-type="header"><div class="elementor-widget-heading"><h2>Menu</h2></div></div>' +
    '<div data-elementor-type="single-post"><div class="elementor-widget-theme-post-content"><div class="elementor-widget-container"><p>Body</p></div></div></div>';
  expect(blocksFromRenderedHtml(html, 'xxn')).toEqual([{ kind: 'text', html: '<p>Body</p>' }]);
});

test('a carousel of templates named by title pulls in each template', () => {
  const byTitle: Record<string, ElementorNode[]> = {
    'New xx explorer': widget('heading', { title: 'xx explorer' }),
    'Vote xx': widget('heading', { title: 'VoteXX' }),
  };
  const c = { ...ctx, resolveTemplateByTitle: (t: string) => byTitle[t] };
  const carousel = widget('premium-carousel-widget', {
    premium_carousel_content_type: 'repeater',
    premium_carousel_templates_repeater: [{ premium_carousel_repeater_item: 'New xx explorer' }, { premium_carousel_repeater_item: 'Vote xx' }, { premium_carousel_repeater_item: 'Missing' }],
  });
  expect(extractBlocks(carousel, c)).toEqual([
    { kind: 'heading', level: 2, text: 'xx explorer' },
    { kind: 'heading', level: 2, text: 'VoteXX' },
  ]);
});

test('a text block holding only a shortcode is dropped', () => {
  expect(extractBlocks(widget('text-editor', { editor: '<p>[elementor-template id="6696"]</p>' }), ctx)).toEqual([]);
});

test('a plain WordPress page body becomes a text block, unless it is only shortcodes', () => {
  expect(postContentBlocks('<p>Hello <a href="https://xx.network/nodes/">nodes</a></p>', 'xxn')).toEqual([{ kind: 'text', html: '<p>Hello <a href="/nodes/">nodes</a></p>' }]);
  expect(postContentBlocks('[elementor-template id="6696"]', 'xxn')).toEqual([]);
  expect(postContentBlocks('', 'xxn')).toEqual([]);
});

test('decorative layout images are recognised by name', () => {
  for (const d of ['/wp-content/uploads/2021/10/full-suite-detail-bg@3x.png', '/wp-content/uploads/2021/10/horizontal-line-detail-bg@3x-1030x135.png', '/wp-content/uploads/2021/10/side-image-05.png', '/wp-content/uploads/2021/10/icon-discord.png', '/wp-content/uploads/2021/12/the-future-of-communication-bg-detail@3x-2.png'])
    expect(isDecorative(d)).toBe(true);
  for (const c of ['/wp-content/uploads/2022/08/project_icon-1.png', '/wp-content/uploads/2023/11/cMixx__Dark-Green-e1700192996268.png', '/wp-content/uploads/2022/01/team-photo-keith-millette.png', '/wp-content/uploads/2024/04/roadmap.jpg'])
    expect(isDecorative(c)).toBe(false);
});

test('decorative images are not extracted', () => {
  expect(extractBlocks(widget('image', { image: { url: 'https://xx.network/wp-content/uploads/2021/10/side-image-05.png' } }), ctx)).toEqual([]);
});

test('a clickable column becomes one linked card', () => {
  const column: ElementorNode[] = [{
    id: 'c', elType: 'column', settings: { column_link: { url: 'https://discord.xx.network' } }, elements: [
      ...widget('image', { image: { url: 'https://xx.network/wp-content/uploads/2021/10/discord-logo.png' } }),
      ...widget('heading', { title: 'Discord' }),
      ...widget('text-editor', { editor: '<p>Chat with us.</p>' }),
    ],
  }];
  expect(extractBlocks(column, ctx)).toEqual([
    { kind: 'card', title: 'Discord', html: '<p>Chat with us.</p>', image: '/wp-content/uploads/2021/10/discord-logo.png', href: 'https://discord.xx.network' },
  ]);
});

test('a clickable column in rendered HTML becomes one linked card', () => {
  const html = '<div data-elementor-type="wp-page"><div class="elementor-column" data-column-clickable="https://xx.network/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf"><div class="elementor-widget-text-editor" data-column-clickable="x"><p>WHITEPAPER</p></div><div class="elementor-widget-text-editor"><p>Network</p></div></div></div>';
  expect(blocksFromRenderedHtml(html, 'xxn')).toEqual([
    { kind: 'card', title: 'WHITEPAPER', html: '<p>Network</p>', href: '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' },
  ]);
});

test("Elementor's placeholder video is not content", () => {
  expect(extractBlocks(widget('video', { youtube_url: 'https://www.youtube.com/watch?v=XHOmBV4js_E' }), ctx)).toEqual([]);
});

test('a clickable column holding a whole section (several images) is not squeezed into a card', () => {
  const column: ElementorNode[] = [{
    id: 'c', elType: 'column', settings: { column_link: { url: 'https://carbon.website' } }, elements: [
      ...widget('heading', { title: 'Partners' }),
      ...widget('image', { image: { url: 'https://xx.network/wp-content/uploads/a-logo.png' } }),
      ...widget('image', { image: { url: 'https://xx.network/wp-content/uploads/b-logo.png' } }),
    ],
  }];
  expect(extractBlocks(column, ctx).map((b) => b.kind)).toEqual(['heading', 'image', 'image']);
});

test("a clickable column around a single unlinked card gives the card the column's link", () => {
  const column: ElementorNode[] = [{
    id: 'c', elType: 'column', settings: { column_link: { url: 'https://discord.xx.network' } }, elements: widget('icon-box', { title_text: 'Discord', description_text: '' }),
  }];
  expect(extractBlocks(column, ctx)).toEqual([{ kind: 'card', title: 'Discord', html: '', href: 'https://discord.xx.network' }]);
});

test("an unlinked list inside a clickable column takes the column's link", () => {
  const column: ElementorNode[] = [{
    id: 'c', elType: 'column', settings: { column_link: { url: 'https://xx.network/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' } },
    elements: widget('icon-list', { icon_list: [{ text: 'Whitepaper: Network' }] }),
  }];
  expect(extractBlocks(column, ctx)).toEqual([{ kind: 'list', items: [{ text: 'Whitepaper: Network', href: '/wp-content/uploads/2021/10/xx-whitepaper-v2.0.pdf' }] }]);
});

test('white logos made for the old dark backgrounds are decoration', () => {
  expect(isDecorative('/wp-content/uploads/2024/10/Logo_xx-network_white_no_white_space.png')).toBe(true);
  expect(isDecorative('/wp-content/uploads/2021/10/xx-network_logotype_white.svg')).toBe(true);
  expect(isDecorative('/wp-content/uploads/2023/05/carbon-logo.png')).toBe(false);
});

test('a heading keeps its link; one the old site showed as a paragraph is a paragraph', () => {
  expect(extractBlocks(widget('heading', { title: 'Partners and Collaboration:', link: { url: 'https://hub.xx.network/partners' } }), ctx)).toEqual([
    { kind: 'heading', level: 2, text: 'Partners and Collaboration:', href: 'https://hub.xx.network/partners' },
  ]);
  // Elementor's "heading" widget with size p: the coloured <span> was the visible link.
  expect(extractBlocks(widget('heading', { title: 'For general inquiries, please <span>email us.</span>', header_size: 'p', link: { url: 'mailto:info@xx.network' } }), ctx)).toEqual([
    { kind: 'text', html: '<p>For general inquiries, please <a href="mailto:info@xx.network">email us.</a></p>' },
  ]);
  expect(extractBlocks(widget('heading', { title: 'Explore our <span>documentation</span> or contact us.', header_size: 'p', link: { url: 'https://learn.xx.network' } }), ctx)).toEqual([
    { kind: 'text', html: '<p>Explore our <a href="https://learn.xx.network">documentation</a> or contact us.</p>' },
  ]);
  expect(extractBlocks(widget('heading', { title: 'Read the <span>guide</span>.', header_size: 'p', link: { url: '/nodes/' } }), ctx)).toEqual([
    { kind: 'text', html: '<p>Read the <a href="/nodes/">guide</a>.</p>' },
  ]);
  expect(extractBlocks(widget('heading', { title: 'Learn more about <br>the technology.', header_size: 'p' }), ctx)).toEqual([
    { kind: 'text', html: '<p>Learn more about the technology.</p>' },
  ]);
  // No span to carry the link: the whole sentence is the link.
  expect(extractBlocks(widget('heading', { title: 'Read the guide', header_size: 'div', link: { url: '/nodes/' } }), ctx)).toEqual([
    { kind: 'text', html: '<p><a href="/nodes/">Read the guide</a></p>' },
  ]);
});

test('a card made from headings escapes their text (decoded entities must not become tags)', () => {
  const card = blocksToCard([{ kind: 'heading', level: 3, text: 'Title' }, { kind: 'heading', level: 4, text: '<img src=x onerror=alert(1)> & co' }], '/x/');
  expect(card).toEqual({ kind: 'card', title: 'Title', html: '<p>&lt;img src=x onerror=alert(1)&gt; &amp; co</p>', href: '/x/' });
});
