import _toPairs from 'lodash/toPairs';
import { describe, expect, it } from 'vitest';
import { READ_KEY, readLessons, setRead } from './read';

const memoryStorage = (initial: Record<string, string> = {}) => {
  const store = new Map(_toPairs(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
};

describe('read lessons', () => {
  it('starts empty and ignores broken storage', () => {
    expect(readLessons(memoryStorage())).toEqual([]);
    expect(readLessons(memoryStorage({ [READ_KEY]: '{nope' }))).toEqual([]);
    expect(readLessons(memoryStorage({ [READ_KEY]: '{"a":1}' }))).toEqual([]);
    expect(readLessons(memoryStorage({ [READ_KEY]: '["network/dns",3]' }))).toEqual(['network/dns']);
  });

  it('marks a lesson once, however many times it is marked', () => {
    const storage = memoryStorage();
    setRead({ storage, id: 'network/dns', read: true });
    expect(setRead({ storage, id: 'network/dns', read: true })).toEqual(['network/dns']);
    expect(setRead({ storage, id: 'network/tls', read: true })).toEqual(['network/dns', 'network/tls']);
    expect(readLessons(storage)).toEqual(['network/dns', 'network/tls']);
  });

  it('unmarks a lesson and leaves the others', () => {
    const storage = memoryStorage({ [READ_KEY]: '["network/dns","network/tls"]' });
    expect(setRead({ storage, id: 'network/dns', read: false })).toEqual(['network/tls']);
    expect(readLessons(storage)).toEqual(['network/tls']);
    expect(setRead({ storage, id: 'cloud/vpc', read: false })).toEqual(['network/tls']);
  });

  it('does not record a line overview page as a lesson', () => {
    const storage = memoryStorage({ [READ_KEY]: '["network/dns"]' });
    expect(setRead({ storage, id: 'network', read: true })).toEqual(['network/dns']);
    expect(readLessons(storage)).toEqual(['network/dns']);
  });

  it('still returns the list when storage refuses the write', () => {
    const storage = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(setRead({ storage, id: 'network/dns', read: true })).toEqual(['network/dns']);
  });

  it('reads as empty when storage refuses the read', () => {
    const storage = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readLessons(storage)).toEqual([]);
  });

  it('ignores the list that page loads used to write, and drops it on the first save', () => {
    const storage = memoryStorage({ 'hbh:visited': '["network/dns"]' });
    expect(readLessons(storage)).toEqual([]);
    setRead({ storage, id: 'network/ip-addresses', read: true });
    expect(storage.getItem('hbh:visited')).toBeNull();
    expect(readLessons(storage)).toEqual(['network/ip-addresses']);
  });
});
