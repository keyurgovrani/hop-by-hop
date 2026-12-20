import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import _compact from 'lodash/compact';
import _endsWith from 'lodash/endsWith';
import _filter from 'lodash/filter';
import _keyBy from 'lodash/keyBy';
import _map from 'lodash/map';
import _sortBy from 'lodash/sortBy';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { stationsForLine } from '../lib/stations.ts';

// The footer walks the sidebar order. Three links break that order by hand, and neither the
// build nor check:content looks at them, so these tests read the real lesson files.
const docsDirectory = fileURLToPath(new URL('../content/docs/', import.meta.url));

const lessons = _map(
  _sortBy(_filter(readdirSync(docsDirectory, { recursive: true, encoding: 'utf8' }), (name) => _endsWith(name, '.mdx'))),
  (name) => {
    const text = readFileSync(`${docsDirectory}${name}`, 'utf8');
    const data = parse(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '');
    // A line's index.mdx has the line id as its entry id.
    return { id: name.replace(/(\/index)?\.mdx$/, ''), text, data };
  },
);
const entries = _map(lessons, ({ id, data }) => ({ id, title: data.title, order: data.sidebar?.order, express: data.express }));
const lessonsById = _keyBy(lessons, 'id');
const dataOf = (id: string) => lessonsById[id]?.data;

const [tour, firstCase] = stationsForLine({ entries, lineId: 'express' });
const [firstNetwork] = stationsForLine({ entries, lineId: 'network' });

describe('reading path links', () => {
  it('sends the tour on to the first Network lesson', () => {
    expect(dataOf(tour.id)?.next).toEqual({ link: firstNetwork.href, label: firstNetwork.title });
  });

  it('sends the first Network lesson back to the tour', () => {
    expect(dataOf(firstNetwork.id)?.prev).toEqual({ link: tour.href, label: tour.title });
  });

  it('sends the end of the lines on to the first case file', () => {
    expect(dataOf('express')?.next).toEqual({ link: firstCase.href, label: firstCase.title });
  });
});

describe('tour stops', () => {
  it('has a "Stop N." heading for every lesson that sets express, so its chip lands on a real anchor', () => {
    const tourText = lessonsById[tour.id]?.text ?? '';
    const headingStops = _map([...tourText.matchAll(/^## Stop (\d+)\./gm)], (match) => Number(match[1]));
    expect(_sortBy(headingStops)).toEqual(_sortBy(_compact(_map(entries, 'express'))));
  });
});
