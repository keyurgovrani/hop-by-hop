import _uniq from 'lodash/uniq';

export const VISITED_KEY = 'hbh:visited';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = ReadableStorage & Pick<Storage, 'setItem'>;

// Station ids the reader has opened, as entry ids such as "network/ip-addresses".
export function readVisited(storage: ReadableStorage): string[] {
  try {
    const parsed = JSON.parse(storage.getItem(VISITED_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

// Lesson ids have a line and a slug. A line overview such as "network" is a page, not a station.
export function markVisited({ storage, id }: { storage: WritableStorage; id: string }): string[] {
  if (!id.includes('/')) return readVisited(storage);
  const visited = _uniq([...readVisited(storage), id]);
  try {
    storage.setItem(VISITED_KEY, JSON.stringify(visited));
  } catch {
    // Private mode or a full quota. The tick is lost, the page still works.
  }
  return visited;
}
