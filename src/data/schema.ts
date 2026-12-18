// Shared by src/content.config.ts and scripts/check-content.mjs so both
// validate the same fields. No lodash here for the same reason as lines.ts.
import { z } from 'astro/zod';
import { LINE_IDS } from './lines.ts';

// Added on top of Starlight's own fields (title, description, sidebar, ...).
export const lessonFields = z.object({
  description: z.string().min(1),
  interchange: z.array(z.enum(LINE_IDS)).optional(),
  express: z.number().int().positive().optional(),
});

export const glossaryEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use lowercase words joined by hyphens'),
  term: z.string().min(1),
  short: z.string().min(1),
  lesson: z.string().regex(/^\/[a-z0-9-]+\/[a-z0-9-]+\/$/, 'use /<line>/<slug>/'),
});

export type GlossaryEntry = z.infer<typeof glossaryEntrySchema>;
