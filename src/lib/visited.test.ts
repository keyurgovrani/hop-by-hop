import { describe, expect, it } from 'vitest';
import { markVisited, readVisited, VISITED_KEY } from './visited';

const memoryStorage = (initial?: string) => {
  const store = new Map<string, string>(initial === undefined ? [] : [[VISITED_KEY, initial]]);
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
};

describe('visited stations', () => {
  it('starts empty and ignores broken storage', () => {
    expect(readVisited(memoryStorage())).toEqual([]);
    expect(readVisited(memoryStorage('{nope'))).toEqual([]);
    expect(readVisited(memoryStorage('{"a":1}'))).toEqual([]);
  });

  it('records a station once', () => {
    const storage = memoryStorage();
    markVisited({ storage, id: 'network/dns' });
    expect(markVisited({ storage, id: 'network/dns' })).toEqual(['network/dns']);
    expect(markVisited({ storage, id: 'network/tls' })).toEqual(['network/dns', 'network/tls']);
  });

  it('does not record a line overview page as a station', () => {
    const storage = memoryStorage('["network/dns"]');
    expect(markVisited({ storage, id: 'network' })).toEqual(['network/dns']);
    expect(readVisited(storage)).toEqual(['network/dns']);
  });

  it('still returns the list when storage refuses the write', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(markVisited({ storage, id: 'network/dns' })).toEqual(['network/dns']);
  });
});
