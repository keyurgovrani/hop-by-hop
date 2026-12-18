import { z } from 'astro/zod';
import _find from 'lodash/find';
import _groupBy from 'lodash/groupBy';
import _map from 'lodash/map';
import _uniq from 'lodash/uniq';
import { parse as parseYaml } from 'yaml';
import { toolOf } from '../lib/cheatsheet.ts';
import rawEntries from './cheatsheet.yaml?raw';

// Groups are named by the question a reader has. Order here is the order on the page.
export const GROUPS = [
  { id: 'where-it-fails', title: 'Where does the request fail?' },
  { id: 'cluster', title: 'What is going on in the cluster?' },
  { id: 'containers', title: 'What is this container doing?' },
  { id: 'cloud', title: 'What does the cloud account say?' },
  { id: 'delivery', title: 'What shipped, and how do I undo it?' },
  { id: 'identity', title: 'Who is calling, and are they allowed in?' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];

const groupIds = _map(GROUPS, 'id') as [GroupId, ...GroupId[]];

export const cheatEntrySchema = z.object({
  group: z.enum(groupIds),
  /** What the reader is asking, in plain words. */
  question: z.string().min(1),
  /** Copied from a code block in the lesson, in the lesson's own form. */
  command: z.string().min(1),
  /** One or two sentences on what to look for in the output. */
  look: z.string().min(1),
  lesson: z.string().regex(/^\/[a-z0-9-]+\/[a-z0-9-]+\/$/, 'use /<line>/<slug>/'),
});

export type CheatEntry = z.infer<typeof cheatEntrySchema>;

export const ENTRIES: CheatEntry[] = z.array(cheatEntrySchema).parse(parseYaml(rawEntries));

export function entriesByGroup() {
  const grouped = _groupBy(ENTRIES, 'group');
  return _map(GROUPS, ({ id, title }) => {
    const entries = grouped[id] ?? [];
    return { id, title, entries, tools: _uniq(_map(entries, ({ command }) => toolOf(command))) };
  });
}

export function groupTitle(id: GroupId): string {
  return _find(GROUPS, { id })?.title ?? id;
}

// The line folder a lesson lives in, such as "network" for /network/dns/.
export function lineIdOfLesson(lesson: string): string {
  return lesson.split('/')[1] ?? '';
}
