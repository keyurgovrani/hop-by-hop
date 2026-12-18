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

// What a screen reader says for a station. The tooltip shows the same text.
export function stationName({ station, role, stop, lineNames }: { station: Station; role: StationRole; stop?: number; lineNames: Readonly<Record<string, string>> }): string {
  if (role === 'stop') return `Express stop ${stop}, ${station.title}`;
  const connected = _map(station.connections, (lineId) => lineNames[lineId] ?? lineId);
  return connected.length === 0 ? station.title : `${station.title}, interchange with ${joinNames(connected)}`;
}

// The second line of the tooltip: where the station is, then what the lesson covers.
export function stationTip({ station, role, stop, lineNames, description }: { station: Station; role: StationRole; stop?: number; lineNames: Readonly<Record<string, string>>; description?: string }): string {
  const place = role === 'stop' ? `Express route, stop ${stop}, ${lineNames[station.line]} line` : `${lineNames[station.line]} line`;
  return _compact([place, description]).join('. ');
}
