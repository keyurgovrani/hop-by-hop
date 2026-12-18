import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { glossaryLoader } from '@data/glossaryLoader';
import { glossaryEntrySchema, lessonFields } from '@data/schema';

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema({ extend: lessonFields }) }),
  glossary: defineCollection({
    loader: glossaryLoader({ directory: './src/content/glossary/' }),
    schema: glossaryEntrySchema,
  }),
};
