import { describe, expect, it } from 'vitest';
import { groupByLetter, letterOf, matchesQuery } from './glossary';

const items = [
  { id: 'nat', term: 'NAT gateway', short: 'Rewrites private source addresses.' },
  { id: 'cidr', term: 'CIDR', short: 'An address range written as address/prefix.' },
  { id: 'five-xx', term: '5xx', short: 'Server error status codes.' },
  { id: 'ip', term: 'IP address', short: 'Number that names a network interface.' },
  { id: 'cache', term: 'cache', short: 'Stored copy of a response.' },
];

describe('groupByLetter', () => {
  it('groups case-insensitively, sorts terms, and puts symbols last', () => {
    const groups = groupByLetter(items);
    expect(groups.map((group) => group.letter)).toEqual(['C', 'I', 'N', '#']);
    expect(groups[0].items.map((item) => item.id)).toEqual(['cache', 'cidr']);
  });
});

describe('letterOf', () => {
  it('uses # for digits', () => {
    expect(letterOf('5xx')).toBe('#');
    expect(letterOf(' dns')).toBe('D');
  });
});

describe('matchesQuery', () => {
  it('matches every word against term and short text, ignoring case', () => {
    expect(matchesQuery({ item: items[0], query: 'nat private' })).toBe(true);
    expect(matchesQuery({ item: items[0], query: 'nat public' })).toBe(false);
    expect(matchesQuery({ item: items[1], query: '' })).toBe(true);
  });
});
