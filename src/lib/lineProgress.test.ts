import { describe, expect, it } from 'vitest';
import { continueStation } from './lineProgress';

const stationIds = ['network/ip-addresses', 'network/cidr-and-subnets', 'network/ports-and-sockets'];

describe('continueStation', () => {
  it('returns nothing before the reader has read a station on the line', () => {
    expect(continueStation({ stationIds, read: [] })).toBeUndefined();
    expect(continueStation({ stationIds, read: ['cloud/vpc', 'network'] })).toBeUndefined();
  });

  it('returns the first station not read, even when an earlier one was skipped', () => {
    expect(continueStation({ stationIds, read: ['network/ip-addresses'] })).toBe('network/cidr-and-subnets');
    expect(continueStation({ stationIds, read: ['network/cidr-and-subnets'] })).toBe('network/ip-addresses');
  });

  it('returns nothing once every station is read', () => {
    expect(continueStation({ stationIds, read: stationIds })).toBeUndefined();
  });
});
