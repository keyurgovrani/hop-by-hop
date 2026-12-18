import { getCollection } from 'astro:content';
import _map from 'lodash/map';
import _mapValues from 'lodash/mapValues';
import { LINES_BY_ID, type LineId } from '@data/lines';
import { stationsForLine, type Station } from './stations';

// Every station on every line, read from lesson frontmatter. The rail, the lesson
// header and the home map all use this, so a new lesson file shows up everywhere.
let cached: Promise<Record<LineId, Station[]>> | undefined;

export function getAllStations(): Promise<Record<LineId, Station[]>> {
  cached ??= getCollection('docs').then((docs) => {
    const entries = _map(docs, (doc) => ({
      id: doc.id,
      title: doc.data.title,
      order: doc.data.sidebar.order,
      interchange: doc.data.interchange,
      express: doc.data.express,
    }));
    return _mapValues(LINES_BY_ID, (line) => stationsForLine({ entries, lineId: line.id }));
  });
  return cached;
}

export async function getStations(lineId: LineId): Promise<Station[]> {
  return (await getAllStations())[lineId];
}
