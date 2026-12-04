import { LOCALES } from '../../packages/design/src/i18n.ts';
import { blogPaths, currentPaths, localizedPaths } from '../migrate/paths.ts';
import { siteArg } from '../migrate/sites.ts';
import { arg, pool, redirectLists } from './cli.ts';
import { refreshTarget } from './lib.ts';

const site = siteArg();
const base = (arg('--base') ?? 'http://localhost:4321').replace(/\/$/, '');
const probe = process.argv.includes('--probe-variants');
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
const failures: string[] = [];
const notes: string[] = [];
const url = (path: string) => base + encodeURI(path);

async function get(u: string, follow = false): Promise<{ status: number; location: string | null; body: string }> {
  try {
    const r = await fetch(u, { redirect: follow ? 'follow' : 'manual', signal: AbortSignal.timeout(20000) });
    return { status: r.status, location: r.headers.get('location'), body: follow || r.status === 200 ? await r.text() : '' };
  } catch (e) {
    return { status: 0, location: null, body: String(e) };
  }
}

const pages = [...new Set([...currentPaths(site), ...blogPaths(site)])];
await pool(pages, 8, async (path) => {
  const r = await get(url(path));
  if (r.status !== 200) failures.push(`page ${path} → ${r.status}`);
});

// Every translated copy answers, in its own language.
const translated = localizedPaths(site).flatMap((path) => LOCALES.map((l) => ({ path: `/${l.code}${path}`, lang: l.lang })));
await pool(translated, 8, async ({ path, lang }) => {
  const r = await get(url(path));
  if (r.status !== 200) failures.push(`page ${path} → ${r.status}`);
  else if (!r.body.includes(`<html lang="${lang}"`)) failures.push(`page ${path} is not marked lang="${lang}"`);
});

const redirects = redirectLists(site);
await pool(redirects, 8, async ({ from, to, note }) => {
  const r = await get(url(from));
  if (note === 'copy') {
    // Served as a copy of its document (an old /x.pdf address), so it answers directly.
    if (r.status !== 200) failures.push(`copy ${from} → ${r.status}`);
    return;
  }
  const landed = r.status === 200 ? refreshTarget(r.body) : r.status >= 300 && r.status < 400 ? r.location : null;
  if (!landed) return void failures.push(`redirect ${from} → status ${r.status}, no forward`);
  const expected = to;
  const normalized = landed.startsWith(base) ? landed.slice(base.length) : landed;
  if (normalized !== expected && decodeURI(normalized) !== expected) failures.push(`redirect ${from} → ${landed} (expected ${to})`);
  if (/^https?:/.test(to)) {
    if (process.argv.includes('--skip-external')) return;
    const t = await get(to, true);
    if (t.status < 200 || t.status >= 400) failures.push(`redirect ${from} → external ${to} → ${t.status}`);
  } else {
    const t = await get(url(to), true);
    if (t.status !== 200) failures.push(`redirect ${from} → ${to} → ${t.status}`);
  }
});

if (probe) {
  const english = pages.filter((p) => p !== '/').slice(0, 20);
  // Translated copies get their own case rules only when serve-config runs after localize: probe some of them too.
  const translatedSample = english.slice(0, 6).flatMap((p) => ['de', 'ja', 'pt'].map((code) => `/${code}${p}`));
  const sample = [...english, ...translatedSample];
  await pool(sample, 8, async (path) => {
    const capitalised = path.replace(/^\/([a-z]{2})\/(.)/, (m, code: string, c: string) => (translatedSample.includes(path) ? `/${code.toUpperCase()}/${c.toUpperCase()}` : m));
    for (const v of [path.replace(/\/$/, ''), translatedSample.includes(path) ? capitalised : path.replace(/^\/(.)/, (_, c: string) => `/${c.toUpperCase()}`)]) {
      if (v === path) continue;
      const r = await get(url(v), true);
      const line = `variant ${v} → ${r.status}`;
      if (r.status !== 200) (local ? notes : failures).push(line);
    }
  });
}

console.log(`${site} @ ${base}: ${pages.length} pages, ${translated.length} translated pages, ${redirects.length} redirects checked; ${failures.length} failures`);
for (const f of failures.sort()) console.log(`  FAIL ${f}`);
for (const n of notes.sort()) console.log(`  note ${n} (reported only on a local server)`);
process.exitCode = failures.length ? 1 : 0;
