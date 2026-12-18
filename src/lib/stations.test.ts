import { describe, expect, it } from 'vitest';
import { expressRoute, lineIdOf, locateStation, stationsForLine, toStation } from './stations';

const entries = [
  { id: 'network', title: 'Network', order: 0 },
  { id: 'network/cidr', title: 'CIDR and subnets', order: 3, interchange: ['cloud', 'network'] },
  { id: 'network/ip-addresses', title: 'IP addresses', order: 1, express: 2 },
  { id: 'network/dns', title: 'DNS', order: 2, express: 1 },
  { id: 'cloud/vpc', title: 'VPCs', order: 1 },
  { id: 'network/unordered', title: 'Zebra' },
];

describe('toStation', () => {
  it('reads line and href from the entry id and drops the line itself from connections', () => {
    expect(toStation(entries[1])).toMatchObject({ line: 'network', href: '/network/cidr/', connections: ['cloud'] });
  });

  it('treats an express number as a connection to the express route', () => {
    expect(toStation(entries[2])?.connections).toEqual(['express']);
  });

  it('skips a line index page', () => {
    expect(toStation(entries[0])).toBeUndefined();
  });
});

describe('stationsForLine', () => {
  it('sorts a line by sidebar.order and leaves out the index', () => {
    const ids = stationsForLine({ entries, lineId: 'network' }).map((station) => station.id);
    expect(ids).toEqual(['network/ip-addresses', 'network/dns', 'network/cidr', 'network/unordered']);
  });

  it('lists the pages of the express folder as ordinary stations', () => {
    const tour = [{ id: 'express/follow-one-request', title: 'Follow one request', order: 1 }];
    expect(stationsForLine({ entries: [...entries, ...tour], lineId: 'express' })).toHaveLength(1);
  });
});

describe('expressRoute', () => {
  it('orders lessons by express number, across folders', () => {
    expect(expressRoute({ entries }).map((station) => station.id)).toEqual(['network/dns', 'network/ip-addresses']);
  });
});

describe('locateStation', () => {
  const stations = stationsForLine({ entries, lineId: 'network' });

  it('finds the position and the neighbours', () => {
    const found = locateStation({ stations, id: 'network/dns' });
    expect(found).toMatchObject({ index: 1, total: 4 });
    expect(found.previous?.id).toBe('network/ip-addresses');
    expect(found.next?.id).toBe('network/cidr');
  });

  it('has no next stop at the end of the line', () => {
    expect(locateStation({ stations, id: 'network/unordered' }).next).toBeUndefined();
  });

  it('reports index -1 for a page that is not a station', () => {
    expect(locateStation({ stations, id: 'network' }).index).toBe(-1);
  });
});

describe('lineIdOf', () => {
  it('maps entry ids to lines', () => {
    expect(lineIdOf('cloud/vpc')).toBe('cloud');
    expect(lineIdOf('cloud')).toBe('cloud');
    expect(lineIdOf('glossary')).toBeUndefined();
  });
});
