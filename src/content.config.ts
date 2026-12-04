/** Content collections. Guides are Markdown files in `src/content/guides`, written in our own words. */
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const guides = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    /** Position in the guides list, lowest first. */
    order: z.number(),
    updated: z.coerce.date(),
    /** Ids from `src/data/knowledge/sources.json`. */
    sources: z.array(z.string()).default([]),
  }),
});

export const collections = { guides };
