import _find from 'lodash/find';
import _flatMap from 'lodash/flatMap';
import _map from 'lodash/map';
import _reduce from 'lodash/reduce';
import { fail, isFailure, ok, type Parsed } from './result';

/** An IPv4 range. Addresses are unsigned 32-bit numbers, so `10.0.0.1` is 167772161. */
export interface Cidr {
  prefix: number;
  /** First address of the range. */
  first: number;
  last: number;
  mask: number;
  count: number;
  /** The reader typed an address that is not the start of its range, such as 10.0.0.5/24. */
  hostBitsSet: boolean;
}

export type Placement = 'below' | 'inside' | 'above';

export interface AllowlistRow {
  entry: string;
  cidr: Parsed<Cidr>;
  matches: boolean;
}

const DIGITS_ONLY = /^\d+$/;

function parseOctet(part: string): Parsed<number> {
  if (part === '') return fail({ code: 'octet-empty', message: 'A part between the dots is empty. Write a number from 0 to 255 there.' });
  if (!DIGITS_ONLY.test(part)) return fail({ code: 'octet-format', message: `"${part}" is not a number. Each part is digits from 0 to 255.` });
  if (part.length > 1 && part.startsWith('0')) {
    return fail({ code: 'octet-leading-zero', message: `Write ${part} as ${Number(part)}. Some tools read a leading zero as octal, which is a different number.` });
  }
  const value = Number(part);
  if (value > 255) return fail({ code: 'octet-range', message: `${part} is too big. Each part is from 0 to 255.` });
  return ok(value);
}

export function parseIpv4(text: string): Parsed<number> {
  const trimmed = text.trim();
  if (trimmed === '') return fail({ code: 'empty', message: 'Type an address, such as 10.0.0.1.' });
  const parts = trimmed.split('.');
  if (parts.length !== 4) {
    return fail({ code: 'octet-count', message: `An address has four numbers separated by dots, such as 10.0.0.1. This one has ${parts.length}.` });
  }
  const octets = _map(parts, parseOctet);
  const failure = _find(octets, isFailure);
  if (failure) return failure;
  const values = _flatMap(octets, (octet) => (octet.ok ? [octet.value] : []));
  return ok(_reduce(values, (total, value) => total * 256 + value, 0));
}

export function parseCidr(text: string): Parsed<Cidr> {
  const trimmed = text.trim();
  if (trimmed === '') return fail({ code: 'empty', message: 'Type a range, such as 10.0.0.0/16.' });
  const parts = trimmed.split('/');
  if (parts.length > 2) return fail({ code: 'prefix-format', message: 'Use one slash, as in 10.0.0.0/16.' });
  const address = parseIpv4(parts[0]);
  if (isFailure(address)) return address;
  if (parts.length === 1) {
    return fail({ code: 'prefix-missing', message: 'Add a slash and a prefix length after the address, such as 10.0.0.0/16. Use /32 for one address.' });
  }
  if (!DIGITS_ONLY.test(parts[1])) {
    return fail({ code: 'prefix-format', message: `The prefix length must be a whole number from 0 to 32, not "${parts[1]}".` });
  }
  const prefix = Number(parts[1]);
  if (prefix > 32) return fail({ code: 'prefix-range', message: `The prefix length is from 0 to 32. ${prefix} is too big.` });
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const first = (address.value & mask) >>> 0;
  return ok({
    prefix,
    first,
    last: (first | ~mask) >>> 0,
    mask,
    count: 2 ** (32 - prefix),
    hostBitsSet: first !== address.value,
  });
}

export function formatIpv4(value: number): string {
  return _map([24, 16, 8, 0], (shift) => (value >>> shift) & 255).join('.');
}

/** The 32 bits as a string of 0 and 1. */
export function toBits(value: number): string {
  return value.toString(2).padStart(32, '0');
}

export function locateAddress({ cidr, address }: { cidr: Cidr; address: number }): Placement {
  if (address < cidr.first) return 'below';
  return address > cidr.last ? 'above' : 'inside';
}

/** 1-based position of the first network bit where `address` differs from the range, or null when it matches. */
export function firstDifferingBit({ cidr, address }: { cidr: Cidr; address: number }): number | null {
  const difference = ((address ^ cidr.first) & cidr.mask) >>> 0;
  return difference === 0 ? null : Math.clz32(difference) + 1;
}

/** Checks every entry, in order, against one address. An entry that does not parse never matches. */
export function evaluateAllowlist({ entries, address }: { entries: readonly string[]; address: number }): AllowlistRow[] {
  return _map(entries, (entry) => {
    const cidr = parseCidr(entry);
    return { entry, cidr, matches: cidr.ok && locateAddress({ cidr: cidr.value, address }) === 'inside' };
  });
}
