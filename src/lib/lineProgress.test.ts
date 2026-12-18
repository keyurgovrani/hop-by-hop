import { describe, expect, it } from 'vitest';
import { continueStation } from './lineProgress';

const stationIds = ['network/ip-addresses', 'network/cidr-and-subnets', 'network/ports-and-sockets'];

describe('continueStation', () => {
  it('returns nothing before the reader has visited a station on the line', () => {
    expect(continueStation({ stationIds, visited: [] })).toBeUndefined();
    expect(continueStation({ stationIds, visited: ['cloud/vpc', 'network'] })).toBeUndefined();
  });

  it('returns the first station not visited, even when an earlier one was skipped', () => {
    expect(continueStation({ stationIds, visited: ['network/ip-addresses'] })).toBe('network/cidr-and-subnets');
    expect(continueStation({ stationIds, visited: ['network/cidr-and-subnets'] })).toBe('network/ip-addresses');
  });

  it('returns nothing once every station is visited', () => {
    expect(continueStation({ stationIds, visited: stationIds })).toBeUndefined();
  });
});
