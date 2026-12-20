import _uniq from 'lodash/uniq';
import _without from 'lodash/without';

export const READ_KEY = 'hbh:read';
// Page loads wrote this list, so it says nothing about what a reader finished. readLessons deletes it.
const LEGACY_VISITED_KEY = 'hbh:visited';

// The read button fires this on window after every write, with the new list as `detail`.
export const READ_CHANGE_EVENT = 'hbh:read-change';
declare global {
  interface WindowEventMap {
    'hbh:read-change': CustomEvent<string[]>;
  }
}

type ReadableStorage = Pick<Storage, 'getItem' | 'removeItem'>;
type WritableStorage = ReadableStorage & Pick<Storage, 'setItem'>;

// Lesson ids the reader marked as read, as entry ids such as "network/ip-addresses".
export function readLessons(storage: ReadableStorage): string[] {
  try {
    storage.removeItem(LEGACY_VISITED_KEY);
    const parsed = JSON.parse(storage.getItem(READ_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

// Lesson ids have a line and a slug. A line overview such as "network" is a page, not a lesson.
export function setRead({ storage, id, read }: { storage: WritableStorage; id: string; read: boolean }): string[] {
  if (!id.includes('/')) return readLessons(storage);
  const lessons = readLessons(storage);
  const updated = read ? _uniq([...lessons, id]) : _without(lessons, id);
  try {
    storage.setItem(READ_KEY, JSON.stringify(updated));
  } catch {
    // Private mode or a full quota. The change is lost on reload, the page still works.
  }
  return updated;
}
