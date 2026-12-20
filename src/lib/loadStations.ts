import type { MarkdownHeading } from 'astro';
import { getCollection, getEntry, render } from 'astro:content';
import _keyBy from 'lodash/keyBy';
import _map from 'lodash/map';
import _mapValues from 'lodash/mapValues';
import { LINES_BY_ID, type LineId } from '@data/lines';
import { expressRoute, stationsForLine, tourStopSlug, type Station } from './stations';

async function toEntries() {
  const docs = await getCollection('docs');
  return _map(docs, (doc) => ({
    id: doc.id,
    title: doc.data.title,
    order: doc.data.sidebar.order,
    interchange: doc.data.interchange,
    express: doc.data.express,
  }));
}

// Every station on every line, read from lesson frontmatter. The rail, the lesson
// header and the home map all use this, so a new lesson file shows up everywhere.
let cached: Promise<Record<LineId, Station[]>> | undefined;

export function getAllStations(): Promise<Record<LineId, Station[]>> {
  cached ??= toEntries().then((entries) =>
    _mapValues(LINES_BY_ID, (line) => stationsForLine({ entries, lineId: line.id })),
  );
  return cached;
}

// The express route stops, in order. They live in other lines' folders, so they are not in the "express" entry above.
let cachedRoute: Promise<Station[]> | undefined;

export function getExpressRoute(): Promise<Station[]> {
  cachedRoute ??= toEntries().then((entries) => expressRoute({ entries }));
  return cachedRoute;
}

// Lesson titles by entry id. A lookup here avoids the "entry not found" warning getEntry logs.
let cachedTitles: Promise<Record<string, string>> | undefined;

export function getDocTitles(): Promise<Record<string, string>> {
  cachedTitles ??= getCollection('docs').then((docs) => _mapValues(_keyBy(docs, 'id'), (doc) => doc.data.title));
  return cachedTitles;
}

// The tour page and its headings, read once. The first express station is the tour.
let cachedTour: Promise<{ href: string; headings: MarkdownHeading[] } | undefined> | undefined;

async function loadTour() {
  const [tour] = (await getAllStations()).express;
  const entry = tour && (await getEntry('docs', tour.id));
  return tour && entry && { href: tour.href, headings: (await render(entry)).headings };
}

// Where an express chip points: the tour, at the "Stop N" heading when the tour has one.
export async function getTourStopHref(stop: number): Promise<string | undefined> {
  cachedTour ??= loadTour();
  const tour = await cachedTour;
  const slug = tourStopSlug({ headings: tour?.headings ?? [], stop });
  return tour && (slug ? `${tour.href}#${slug}` : tour.href);
}

export async function getStations(lineId: LineId): Promise<Station[]> {
  return (await getAllStations())[lineId];
}
