import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { stationCount, stationName, stationTip } from './mapLabels';
import type { Station } from './stations';

const lineNames = { network: 'Network', cloud: 'Cloud', security: 'Security', express: 'Express route' };
const station: Station = { id: 'network/nat', line: 'network', title: 'NAT', href: '/network/nat/', order: 9, connections: [] };

describe('stationCount', () => {
  it('reads naturally at zero, one and many', () => {
    expect(_map([0, 1, 16], stationCount)).toEqual(['No stations yet', '1 station', '16 stations']);
  });
});

describe('stationName', () => {
  it('names the lines an interchange connects to', () => {
    expect(stationName({ station: { ...station, connections: ['cloud', 'security'] }, role: 'lane', lineNames })).toBe('NAT, interchange with Cloud and Security');
    expect(stationName({ station: { ...station, connections: ['cloud'] }, role: 'lane', lineNames })).toBe('NAT, interchange with Cloud');
  });
  it('leaves a plain station as its title and numbers an express stop', () => {
    expect(stationName({ station, role: 'lane', lineNames })).toBe('NAT');
    expect(stationName({ station, role: 'stop', stop: 4, lineNames })).toBe('Express stop 4, NAT');
  });
});

describe('stationTip', () => {
  it('puts the place first and the lesson summary after it', () => {
    expect(stationTip({ station, role: 'lane', lineNames, description: 'How a router rewrites addresses' })).toBe('Network line. How a router rewrites addresses');
    expect(stationTip({ station, role: 'stop', stop: 4, lineNames })).toBe('Express route, stop 4, Network line');
  });
});
