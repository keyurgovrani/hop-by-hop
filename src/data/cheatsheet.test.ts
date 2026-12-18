import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import _countBy from 'lodash/countBy';
import _filter from 'lodash/filter';
import _forEach from 'lodash/forEach';
import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { lessonHasCommand } from '../lib/cheatsheet.ts';
import { ENTRIES, GROUPS } from './cheatsheet.ts';
import { isLineId } from './lines.ts';

const lessonFile = (lesson: string) => fileURLToPath(new URL(`../content/docs${lesson.replace(/\/$/, '')}.mdx`, import.meta.url));

describe('cheat sheet entries', () => {
  it('has at least one entry in every group', () => {
    const counts = _countBy(ENTRIES, 'group');
    _forEach(GROUPS, ({ id }) => expect(counts[id], `group ${id}`).toBeGreaterThan(0));
  });

  it('links every entry to a lesson that exists, on a known line', () => {
    const missing = _filter(ENTRIES, ({ lesson }) => !existsSync(lessonFile(lesson)));
    expect(_map(missing, 'lesson')).toEqual([]);
    const unknownLine = _filter(ENTRIES, ({ lesson }) => !isLineId(lesson.split('/')[1] ?? ''));
    expect(_map(unknownLine, 'lesson')).toEqual([]);
  });

  it('copies every command from its lesson, line for line', () => {
    const mismatched = _filter(ENTRIES, ({ command, lesson }) => {
      // A missing lesson is reported by the test above.
      if (!existsSync(lessonFile(lesson))) return false;
      const lessonText = readFileSync(lessonFile(lesson), 'utf8');
      return !lessonHasCommand({ command, lessonText });
    });
    expect(_map(mismatched, ({ command, lesson }) => `${lesson} ${command}`)).toEqual([]);
  });

  it('lists each command once and each question once', () => {
    const repeated = (field: 'command' | 'question') =>
      _filter(_countBy(ENTRIES, field), (count) => count > 1).length;
    expect(repeated('command')).toBe(0);
    expect(repeated('question')).toBe(0);
  });
});
