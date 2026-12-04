import rss from '@astrojs/rss';
import { excerptOf } from '@xx/design/dates.ts';
import type { APIContext } from 'astro';
import { getCollection } from 'astro:content';
import { site } from '../site.config.ts';

export async function GET(context: APIContext) {
  const posts = (await getCollection('blog')).sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
  return rss({
    title: `${site.name} blog`,
    description: site.description,
    site: context.site!,
    items: posts.map((p) => ({ title: p.data.title, pubDate: p.data.date, description: p.data.description || excerptOf(p.body ?? ''), link: p.data.oldPath })),
  });
}
