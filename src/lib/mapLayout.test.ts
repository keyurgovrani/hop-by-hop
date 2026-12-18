import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _forEach from 'lodash/forEach';
import _groupBy from 'lodash/groupBy';
import _map from 'lodash/map';
import _mapValues from 'lodash/mapValues';
import _some from 'lodash/some';
import _sortBy from 'lodash/sortBy';
import { describe, expect, it } from 'vitest';
import { LINES } from '@data/lines';
import { parseCurriculum } from './curriculumFixture';
import { findOverlaps, layoutMap, MAP_WIDTH, type MapInput } from './mapLayout';
import { isOctilinear, type Point } from './mapShapes';
import { expressRoute, stationsForLine } from './stations';

const entries = parseCurriculum();

function inputFor(subset: typeof entries): MapInput {
  return {
    lines: LINES,
    stations: _mapValues(_groupBy(LINES, 'id'), ([line]) => stationsForLine({ entries: subset, lineId: line.id })),
    expressStops: expressRoute({ entries: subset }),
  };
}

const full = layoutMap(inputFor(entries));

describe('line geometry', () => {
  it('uses only horizontal, vertical and 45 degree segments', () => {
    _forEach(LINES, (line) => {
      const waypoints: readonly Point[] = line.geometry.waypoints;
      _forEach(waypoints.slice(1), (to, index) => {
        expect(isOctilinear({ from: waypoints[index], to }), `${line.id} segment ${index}`).toBe(true);
      });
    });
  });

  it('gives every line a track', () => {
    _forEach(LINES, (line) => expect(line.geometry.waypoints.length, line.id).toBeGreaterThanOrEqual(2));
  });
});

describe('full curriculum', () => {
  it('places every lesson once on its line, plus one stop per express lesson', () => {
    const lane = _filter(full.stations, (station) => station.role !== 'stop');
    expect(lane).toHaveLength(entries.length);
    expect(new Set(_map(lane, 'key')).size).toBe(entries.length);
    expect(_filter(full.stations, (station) => station.role === 'stop')).toHaveLength(9);
  });

  it('keeps stations in lesson order along each track', () => {
    const lane = _filter(full.stations, (station) => station.role !== 'stop');
    _forEach(_groupBy(lane, 'lineId'), (group) => {
      const ordered = _sortBy(group, (placed) => placed.station.order);
      expect(_map(ordered, 'at')).toEqual(_sortBy(_map(ordered, 'at')));
    });
  });

  it('puts the stops on the trunk in express order', () => {
    const stops = _filter(full.stations, (station) => station.role === 'stop');
    const trunkY = _find(LINES, { id: 'express' })?.geometry.waypoints[0].y;
    _forEach(stops, (stop) => expect(stop.y).toBe(trunkY));
    const byNumber = _sortBy(stops, (stop) => stop.stop ?? 0);
    expect(_map(byNumber, 'x')).toEqual(_sortBy(_map(byNumber, 'x')));
  });

  it('joins every stop to its home lesson with a feeder', () => {
    expect(full.feeders).toHaveLength(9);
  });

  it('keeps every label clear of lines, stations and other labels, inside the map', () => {
    expect(full.problems).toEqual([]);
    expect(findOverlaps(full)).toEqual([]);
  });

  it('fits the page width', () => {
    expect(full.width).toBe(MAP_WIDTH);
    expect(full.height).toBeGreaterThan(0);
  });
});

describe('thin data', () => {
  const hasNaN = (value: unknown): boolean =>
    typeof value === 'number' ? !Number.isFinite(value) : value && typeof value === 'object' ? _some(value, hasNaN) : false;

  it('draws the trunk and the tracks with no lessons at all', () => {
    const empty = layoutMap(inputFor([]));
    expect(empty.stations).toEqual([]);
    expect(empty.tracks.length).toBe(LINES.length);
    expect(empty.trunk.d).not.toBe('');
    expect(hasNaN(empty)).toBe(false);
  });

  it('copes with one lesson per line and no express stops, as the repo has today', () => {
    const one = layoutMap(inputFor(_filter(entries, { order: 1 })));
    expect(one.stations.length).toBeGreaterThan(0);
    expect(hasNaN(one)).toBe(false);
    expect(findOverlaps(one)).toEqual([]);
  });

  it('keeps a stop where its number says when earlier stops are missing', () => {
    const gap = layoutMap(inputFor(_filter(entries, (entry) => !entry.express || entry.express >= 8)));
    const stops = _filter(gap.stations, (station) => station.role === 'stop');
    expect(_map(stops, 'stop')).toEqual([8, 9]);
    expect(hasNaN(gap)).toBe(false);
  });
});
