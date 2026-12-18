import _filter from 'lodash/filter';
import _forEach from 'lodash/forEach';
import _keyBy from 'lodash/keyBy';
import _map from 'lodash/map';
import _uniq from 'lodash/uniq';
import { describe, expect, it } from 'vitest';
import { parseCurriculum } from './curriculumFixture';
import { HOPS, packetPosition, stepOfHop } from './requestJourney';

const lessonsByHref = _keyBy(
  _map(parseCurriculum(), (entry) => ({ ...entry, href: `/${entry.id}/` })),
  'href',
);

describe('HOPS', () => {
  it('starts at the browser and walks the nine express stops in order', () => {
    expect(HOPS[0].stop).toBeUndefined();
    expect(_map(HOPS.slice(1), 'stop')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('has unique ids', () => {
    expect(_uniq(_map(HOPS, 'id'))).toHaveLength(HOPS.length);
  });

  it('links every hop to a curriculum lesson with the same title', () => {
    _forEach(HOPS, (hop) => {
      const lesson = lessonsByHref[hop.href];
      expect(lesson, `${hop.id} links to ${hop.href}`).toBeDefined();
      expect(lesson.title, hop.id).toBe(hop.lesson);
    });
  });

  it('links each express stop to the lesson that carries that stop number', () => {
    _forEach(_filter(HOPS, 'stop'), (hop) => {
      expect(lessonsByHref[hop.href].express, hop.id).toBe(hop.stop);
    });
  });

  it('explains each hop in two sentences', () => {
    _forEach(HOPS, (hop) => {
      expect(hop.note.match(/[.!?](\s|$)/g), hop.id).toHaveLength(2);
    });
  });
});

describe('packetPosition', () => {
  it('runs from the start of the track to the end', () => {
    expect(_map([0, 1, 2, 3, 4], (step) => packetPosition({ step, total: 5 }))).toEqual([0, 25, 50, 75, 100]);
  });

  it('stays at the start when there is nothing to travel', () => {
    expect(packetPosition({ step: 0, total: 1 })).toBe(0);
    expect(packetPosition({ step: 0, total: 0 })).toBe(0);
  });
});

describe('stepOfHop', () => {
  it('finds a hop by id and falls back to the first hop', () => {
    expect(stepOfHop('ingress')).toBe(5);
    expect(stepOfHop('nowhere')).toBe(0);
  });
});
