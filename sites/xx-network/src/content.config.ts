import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const pages = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/pages' }),
  schema: z.object({ title: z.string(), description: z.string(), seoTitle: z.string().optional(), path: z.string() }),
});

const blog = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    description: z.string(),
    seoTitle: z.string().optional(),
    image: z.string().optional(),
    oldPath: z.string(),
  }),
});

/** Pages with their own layout, built from their content blocks (SectionedPage). */
const designed = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/designed' }),
  schema: z.object({ title: z.string(), description: z.string(), seoTitle: z.string().optional(), path: z.string(), blocks: z.array(z.any()) }),
});

export const collections = { pages, blog, designed };
