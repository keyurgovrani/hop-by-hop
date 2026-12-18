import _groupBy from 'lodash/groupBy';
import _sortBy from 'lodash/sortBy';
import _map from 'lodash/map';
import _toLower from 'lodash/toLower';

export interface GlossaryItem {
  id: string;
  term: string;
  short: string;
}

// Terms that start with a digit or symbol, such as "5xx", share the "#" group.
export function letterOf(term: string): string {
  const first = term.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

export function groupByLetter<Item extends GlossaryItem>(items: readonly Item[]): { letter: string; items: Item[] }[] {
  const groups = _groupBy(items, (item) => letterOf(item.term));
  return _sortBy(
    _map(groups, (group, letter) => ({ letter, items: _sortBy(group, (item) => _toLower(item.term)) })),
    // "#" sorts last.
    ({ letter }) => (letter === '#' ? '~' : letter),
  );
}

export function matchesQuery({ item, query }: { item: GlossaryItem; query: string }): boolean {
  const words = _toLower(query).split(/\s+/).filter(Boolean);
  const haystack = _toLower(`${item.term} ${item.short}`);
  return words.every((word) => haystack.includes(word));
}
