// Reads docs/curriculum.md into lesson entries, so layout tests and scratch scripts can build
// the full map without lesson files. Plain array methods instead of lodash: the stub script
// loads this in plain Node, where lodash's extensionless subpaths do not resolve.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LINES } from '../data/lines.ts';
import type { StationEntry } from './stations';

export interface CurriculumEntry extends StationEntry {
  /** The "Must cover" or "The point" cell. Stub lessons use it as their description. */
  description: string;
}

const CURRICULUM_PATH = fileURLToPath(new URL('../../docs/curriculum.md', import.meta.url));

const lineIdByName = new Map<string, string>(LINES.map((line) => [line.name, line.id]));

const cellsOf = (row: string) =>
  row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());

function entriesOfSection(section: string): CurriculumEntry[] {
  const [heading, ...body] = section.split('\n');
  const lineId = lineIdByName.get(heading.trim());
  if (!lineId) return [];
  return body
    .filter((row) => /^\| \d+ \| `/.test(row))
    .map((row) => {
      const [order, slug, title, point, , alsoOn, express] = cellsOf(row);
      // The express folder's table has four columns and its pages are ordinary stations.
      const isExpressFolder = lineId === 'express';
      return {
        id: `${lineId}/${slug.replaceAll('`', '')}`,
        title,
        order: Number(order),
        interchange: isExpressFolder || !alsoOn ? undefined : alsoOn.split(',').map((name) => name.trim()),
        express: isExpressFolder || !express ? undefined : Number(express),
        description: point,
      };
    });
}

export function parseCurriculum(markdown: string = readFileSync(CURRICULUM_PATH, 'utf8')): CurriculumEntry[] {
  return markdown.split(/^## /m).flatMap(entriesOfSection);
}
