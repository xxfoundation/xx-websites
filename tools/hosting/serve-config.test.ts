import { lstat, readdir } from 'node:fs/promises';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import handler from 'serve-handler';
import { caseRewrites, pagePaths, serveConfig } from './serve-config.ts';

const DIST = mkdtempSync(join(tmpdir(), 'serve-'));
const put = (rel: string, body: string) => {
  mkdirSync(dirname(join(DIST, rel)), { recursive: true });
  writeFileSync(join(DIST, rel), body);
};
put('index.html', 'home');
put('404.html', 'not found');
put('nodes/index.html', 'nodes');
put('blog/index.html', 'blog');
put('blog/the-xx-coin/index.html', 'post');
put('de/mission/index.html', '<meta http-equiv="refresh" content="0;url=/#our-mission">');
put('rss.xml', '<rss/>');
put('_astro/site.css', 'css');
put('wp-content/uploads/cMix-logo.png', 'png');

test('every folder with an index.html is a page; asset folders are not', () => {
  expect(pagePaths(DIST)).toEqual(['/blog', '/blog/the-xx-coin', '/de/mission', '/nodes']);
});

test('each page gets one rule pointing at its own index.html', () => {
  expect(caseRewrites(['/nodes', '/blog/the-xx-coin'])).toEqual([
    { source: '/nodes', destination: '/nodes/index.html' },
    { source: '/blog/the-xx-coin', destination: '/blog/the-xx-coin/index.html' },
  ]);
});

test('addresses with characters the rule syntax would read as patterns get no rule', () => {
  expect(caseRewrites(['/a:b', '/(x)', '/x*', '/Upper', '/ok-1.2_3'])).toEqual([
    { source: '/ok-1.2_3', destination: '/ok-1.2_3/index.html' },
  ]);
});

// serve looks files up by exact name on Linux. macOS disks ignore case, so the server here gets an
// lstat that only finds a path when every part of it matches a directory entry exactly.
async function exactLstat(path: string) {
  const parts = relative(DIST, path).split(sep).filter(Boolean);
  let dir = DIST;
  for (const part of parts) {
    if (!(await readdir(dir)).includes(part)) throw Object.assign(new Error(`ENOENT ${path}`), { code: 'ENOENT' });
    dir = join(dir, part);
  }
  return lstat(path);
}

async function serve(paths: string[]) {
  const config = { public: DIST, ...serveConfig(paths) };
  const server = createServer((req, res) => handler(req, res, config, { lstat: exactLstat }));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = async (path: string) => {
    const r = await fetch(base + path, { redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location'), body: await r.text() };
  };
  return { get, close: () => server.close() };
}

test('an address typed with capitals reaches the page, as it did on WordPress', async () => {
  const { get, close } = await serve(pagePaths(DIST));
  try {
    expect(await get('/Nodes/')).toMatchObject({ status: 200, body: 'nodes' });
    expect(await get('/NODES/')).toMatchObject({ status: 200, body: 'nodes' });
    expect(await get('/Blog/The-XX-Coin/')).toMatchObject({ status: 200, body: 'post' });
    expect(await get('/De/Mission/')).toMatchObject({ status: 200 });
    expect(await get('/Nodes')).toMatchObject({ status: 301, location: '/Nodes/' });
  } finally {
    close();
  }
});

test('exact addresses, the feed, files and unknown addresses behave as before', async () => {
  const { get, close } = await serve(pagePaths(DIST));
  try {
    expect(await get('/nodes/')).toMatchObject({ status: 200, body: 'nodes' });
    expect(await get('/')).toMatchObject({ status: 200, body: 'home' });
    expect(await get('/feed/')).toMatchObject({ status: 200, body: '<rss/>' });
    expect(await get('/_astro/site.css')).toMatchObject({ status: 200, body: 'css' });
    expect(await get('/wp-content/uploads/cMix-logo.png')).toMatchObject({ status: 200, body: 'png' });
    expect(await get('/no-such-page/')).toMatchObject({ status: 404, body: 'not found' });
    expect(await get('/Nodes/extra/')).toMatchObject({ status: 404 });
  } finally {
    close();
  }
});

test('without the page rules, a capitalised address misses on an exact-name disk', async () => {
  const { get, close } = await serve([]);
  try {
    expect((await get('/Nodes/')).status).toBe(404);
  } finally {
    close();
  }
});

test('the base rules come first so a page rule never shadows the feed', () => {
  const { rewrites } = serveConfig(['/feed']);
  expect(rewrites[0]).toEqual({ source: '/feed', destination: '/rss.xml' });
});
