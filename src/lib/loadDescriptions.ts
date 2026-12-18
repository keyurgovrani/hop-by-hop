import { getCollection } from 'astro:content';
import _keyBy from 'lodash/keyBy';
import _mapValues from 'lodash/mapValues';

// Lesson summaries by entry id, for the map's tooltips. Station data has no description.
let cached: Promise<Record<string, string>> | undefined;

export function getDocDescriptions(): Promise<Record<string, string>> {
  cached ??= getCollection('docs').then((docs) => _mapValues(_keyBy(docs, 'id'), (doc) => doc.data.description ?? ''));
  return cached;
}
