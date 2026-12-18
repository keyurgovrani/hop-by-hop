import _find from 'lodash/find';
import _some from 'lodash/some';

// The station a "continue" button points at: the first one not yet visited.
// A reader with no visits on this line gets the start button only, so this returns nothing.
export function continueStation({ stationIds, visited }: { stationIds: readonly string[]; visited: readonly string[] }): string | undefined {
  const seen = new Set(visited);
  return _some(stationIds, (id) => seen.has(id)) ? _find(stationIds, (id) => !seen.has(id)) : undefined;
}
