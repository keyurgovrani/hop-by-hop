import _compact from 'lodash/compact';
import _map from 'lodash/map';
import type { Station } from './stations';

type StationRole = 'lane' | 'stop' | 'guide';

export function stationCount(count: number): string {
  if (count === 0) return 'No stations yet';
  return `${count} ${count === 1 ? 'station' : 'stations'}`;
}

function joinNames(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

// What a screen reader says for a station: the lesson, its line, then any other lines it is part of.
// The tooltip shows the same text above the lesson summary.
export function stationName({ station, role, stop, lineNames }: { station: Station; role: StationRole; stop?: number; lineNames: Readonly<Record<string, string>> }): string {
  const lesson = role === 'stop' ? `Express stop ${stop}, ${station.title}` : station.title;
  const connected = _map(station.connections, (lineId) => lineNames[lineId] ?? lineId);
  return _compact([lesson, `${lineNames[station.line] ?? station.line} line`, connected.length > 0 && `also part of ${joinNames(connected)}`]).join(', ');
}
