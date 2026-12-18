import { describe, expect, it } from 'vitest';
import { evaluateAllowlist, firstDifferingBit, formatIpv4, locateAddress, parseCidr, parseIpv4, toBits } from './cidr';
import type { Cidr } from './cidr';

function cidrOf(text: string): Cidr {
  const parsed = parseCidr(text);
  if (!parsed.ok) throw new Error(`bad fixture ${text}`);
  return parsed.value;
}

function addressOf(text: string): number {
  const parsed = parseIpv4(text);
  if (!parsed.ok) throw new Error(`bad fixture ${text}`);
  return parsed.value;
}

describe('parseIpv4', () => {
  it('reads four octets into one number and formats it back', () => {
    expect(parseIpv4('10.0.0.1')).toEqual({ ok: true, value: 167772161 });
    expect(parseIpv4(' 255.255.255.255 ')).toEqual({ ok: true, value: 4294967295 });
    expect(formatIpv4(167772161)).toBe('10.0.0.1');
    expect(formatIpv4(4294967295)).toBe('255.255.255.255');
  });

  it.each([
    ['', 'empty'],
    ['10.0.0', 'octet-count'],
    ['10.0.0.0.1', 'octet-count'],
    ['10..0.1', 'octet-empty'],
    ['10.0.x.1', 'octet-format'],
    ['10.0.0.256', 'octet-range'],
    ['10.0.0.01', 'octet-leading-zero'],
    ['-1.0.0.1', 'octet-format'],
  ])('rejects %j with code %s', (text, code) => {
    const parsed = parseIpv4(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.code).toBe(code);
  });
});

describe('parseCidr', () => {
  it('computes the range of a /16', () => {
    const cidr = cidrOf('10.0.0.0/16');
    expect(formatIpv4(cidr.first)).toBe('10.0.0.0');
    expect(formatIpv4(cidr.last)).toBe('10.0.255.255');
    expect(formatIpv4(cidr.mask)).toBe('255.255.0.0');
    expect(cidr.count).toBe(65536);
    expect(cidr.hostBitsSet).toBe(false);
  });

  it('handles /32, /31 and /0 at the edges', () => {
    expect(cidrOf('203.0.113.7/32')).toMatchObject({ count: 1, first: addressOf('203.0.113.7'), last: addressOf('203.0.113.7') });
    expect(cidrOf('198.51.100.4/31')).toMatchObject({ count: 2, last: addressOf('198.51.100.5') });
    const everything = cidrOf('0.0.0.0/0');
    expect(everything).toMatchObject({ count: 2 ** 32, mask: 0, first: 0, last: 4294967295 });
  });

  it('rounds an address with host bits down to the start of its range', () => {
    const cidr = cidrOf('10.0.0.77/24');
    expect(formatIpv4(cidr.first)).toBe('10.0.0.0');
    expect(cidr.hostBitsSet).toBe(true);
  });

  it.each([
    ['', 'empty'],
    ['10.0.0.0', 'prefix-missing'],
    ['10.0.0.0/', 'prefix-format'],
    ['10.0.0.0/abc', 'prefix-format'],
    ['10.0.0.0/16/8', 'prefix-format'],
    ['10.0.0.0/33', 'prefix-range'],
    ['10.0.0.300/16', 'octet-range'],
  ])('rejects %j with code %s', (text, code) => {
    const parsed = parseCidr(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.code).toBe(code);
  });
});

describe('toBits', () => {
  it('pads to 32 bits', () => {
    expect(toBits(addressOf('192.0.2.10'))).toBe('11000000000000000000001000001010');
    expect(toBits(0)).toHaveLength(32);
  });
});

describe('locateAddress', () => {
  const cidr = cidrOf('10.0.4.0/22');
  it('puts an address below, inside or above the range', () => {
    expect(locateAddress({ cidr, address: addressOf('10.0.3.255') })).toBe('below');
    expect(locateAddress({ cidr, address: addressOf('10.0.4.0') })).toBe('inside');
    expect(locateAddress({ cidr, address: addressOf('10.0.7.255') })).toBe('inside');
    expect(locateAddress({ cidr, address: addressOf('10.0.8.0') })).toBe('above');
  });
});

describe('firstDifferingBit', () => {
  const cidr = cidrOf('10.0.0.0/16');
  it('is null when every network bit matches, whatever the host bits are', () => {
    expect(firstDifferingBit({ cidr, address: addressOf('10.0.200.9') })).toBeNull();
  });
  it('points at the first network bit that differs', () => {
    expect(firstDifferingBit({ cidr, address: addressOf('138.0.0.1') })).toBe(1);
    expect(firstDifferingBit({ cidr, address: addressOf('10.1.0.1') })).toBe(16);
  });
});

describe('evaluateAllowlist', () => {
  const entries = ['203.0.113.0/24', 'nonsense', '203.0.113.64/26', '198.51.100.0/24'];

  it('marks every entry that contains the address, overlaps included', () => {
    const rows = evaluateAllowlist({ entries, address: addressOf('203.0.113.70') });
    expect(rows.map((row) => row.matches)).toEqual([true, false, true, false]);
  });

  it('never matches an entry that does not parse, and keeps its error', () => {
    const [, broken] = evaluateAllowlist({ entries, address: addressOf('203.0.113.70') });
    expect(broken.cidr.ok).toBe(false);
  });

  it('matches nothing for an address outside every entry', () => {
    const rows = evaluateAllowlist({ entries, address: addressOf('192.0.2.1') });
    expect(rows.some((row) => row.matches)).toBe(false);
  });
});
