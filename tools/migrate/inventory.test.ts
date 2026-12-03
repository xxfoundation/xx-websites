import { buildPath, resolveYoast } from './inventory.ts';

test('page paths follow the parent chain', () => {
  expect(buildPath({ type: 'page', slug: 'tech-specs', parent: 10 }, { 10: { slug: 'messenger', parent: 0 } }, 'xxf')).toBe('/messenger/tech-specs/');
});

test('post paths follow each site permalink', () => {
  expect(buildPath({ type: 'post', slug: 'crowdswap', parent: 0 }, {}, 'xxn')).toBe('/blog/crowdswap/');
  expect(buildPath({ type: 'post', slug: 'xx-grants-program-reboot', parent: 0 }, {}, 'xxf')).toBe('/xx-grants-program-reboot/');
});

test('slugs stay percent-encoded as stored', () => {
  expect(buildPath({ type: 'page', slug: '%e6%96%b0', parent: 0 }, {}, 'xxn')).toBe('/%e6%96%b0/');
});

test('Yoast title variables resolve', () => {
  expect(resolveYoast('%%title%% %%sep%% %%sitename%%', { title: 'Nodes', sitename: 'xx network' })).toBe('Nodes | xx network');
  expect(resolveYoast('%%title%% %%page%% %%sep%% %%sitename%%', { title: 'A', sitename: 'S' })).toBe('A | S');
});
