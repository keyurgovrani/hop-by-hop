import _sortBy from 'lodash/sortBy';
import _compact from 'lodash/compact';
import _filter from 'lodash/filter';
import _findIndex from 'lodash/findIndex';
import { isLineId, type LineId } from '@data/lines';

// One lesson as the rail and the map need it.
export interface Station {
  /** Content entry id, such as "network/ip-addresses". */
  id: string;
  line: string;
  title: string;
  href: string;
  order: number;
  /** Lines this station connects to: `interchange` plus the express route when `express` is set. */
  connections: LineId[];
  express?: number;
}

export interface StationEntry {
  id: string;
  title: string;
  order?: number;
  interchange?: readonly string[];
  express?: number;
}

export function toStation(entry: StationEntry): Station | undefined {
  const [line, slug] = entry.id.split('/');
  if (!line || !slug) return undefined;
  const connections = [...(entry.interchange ?? []), ...(entry.express ? ['express'] : [])].filter(
    (connected): connected is LineId => isLineId(connected) && connected !== line,
  );
  return {
    id: entry.id,
    line,
    title: entry.title,
    href: `/${entry.id}/`,
    order: entry.order ?? Number.MAX_SAFE_INTEGER,
    connections,
    express: entry.express,
  };
}

// Stations of one line in riding order. A folder's index.mdx is the line overview, not a station.
export function stationsForLine({ entries, lineId }: { entries: readonly StationEntry[]; lineId: string }): Station[] {
  return _sortBy(
    _filter(_compact(entries.map(toStation)), (station) => station.line === lineId),
    ['order', 'title'],
  );
}

// The express route is the lessons that carry an `express` number, in that order, whatever their folder.
// Pages in the express folder itself (the tour and the case files) are ordinary stations, not stops.
export function expressRoute({ entries }: { entries: readonly StationEntry[] }): Station[] {
  return _sortBy(
    _filter(_compact(entries.map(toStation)), (station) => station.express !== undefined),
    ['express', 'title'],
  );
}

export function locateStation({ stations, id }: { stations: readonly Station[]; id: string }) {
  const index = _findIndex(stations, { id });
  return {
    index,
    total: stations.length,
    previous: index > 0 ? stations[index - 1] : undefined,
    next: index >= 0 ? stations[index + 1] : undefined,
  };
}

// Line id from a content entry id. "network/ip-addresses" and "network" both give "network".
export function lineIdOf(entryId: string): LineId | undefined {
  const [first] = entryId.split('/');
  return first && isLineId(first) ? first : undefined;
}
