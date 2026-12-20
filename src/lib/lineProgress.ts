import _find from 'lodash/find';
import _some from 'lodash/some';

// The station a "continue" button points at: the first one not yet read.
// A reader who has read nothing on this line gets the start button only, so this returns nothing.
export function continueStation({ stationIds, read }: { stationIds: readonly string[]; read: readonly string[] }): string | undefined {
  const seen = new Set(read);
  return _some(stationIds, (id) => seen.has(id)) ? _find(stationIds, (id) => !seen.has(id)) : undefined;
}
