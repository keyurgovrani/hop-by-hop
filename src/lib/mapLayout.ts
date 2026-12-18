// Places every station of the transit map from line geometry and lesson data. Pure functions,
// so the same code runs at build time and in tests against the full curriculum.
//
// How it works:
// - Each line's waypoints are a track. Its stations sit evenly along the track in lesson order.
// - The express line's waypoints are the trunk. Stops sit on it by express number, and each stop
//   is joined to the same lesson on its home line by a short feeder in that line's colour.
// - The express folder's own pages ride a guide track that leaves the browser end of the trunk,
//   drops below every other line and runs right.
// - Labels are placed last. Each station tries a short list of label positions and keeps the
//   first one that touches nothing.
import _compact from 'lodash/compact';
import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _flatMap from 'lodash/flatMap';
import _flatten from 'lodash/flatten';
import _forEach from 'lodash/forEach';
import _map from 'lodash/map';
import _max from 'lodash/max';
import _some from 'lodash/some';
import _sortBy from 'lodash/sortBy';
import _times from 'lodash/times';
import type { Line } from '@data/lines';
import { estimateTextWidth, widestLine, wrapLabel } from './mapText';
import {
  boundsOf,
  boxesOverlap,
  capsuleBoxGap,
  chordBox,
  evenOffsets,
  pathChords,
  poseAt,
  roundedPath,
  type Box,
  type Capsule,
  type Point,
  type RoundedPath,
} from './mapShapes';
import type { Station } from './stations';

export const MAP_WIDTH = 1360;

const TRACK_WIDTH = 8;
const TRUNK_WIDTH = 14;
const FEEDER_WIDTH = 5;
const CORNER_RADIUS = 26;
const FEEDER_RADIUS = 14;
const DOT_SIZE = 22;
const PILL_THICKNESS = 28;
const BULLET_PITCH = 13;
const LABEL_FONT = 13.3;
const LABEL_LINE = 17;
const LABEL_PAD = 3;
const LABEL_GAP = 9;
// Extra room beside the thick double-ink guide track.
const GUIDE_LABEL_EXTRA = 5;
const STOP_INSET = 90;
const STOP_LABEL_CHARS = 15;
const GUIDE_LABEL_CHARS = 26;
const GUIDE_PITCH = 100;
const GUIDE_LEAD = 55;
const GUIDE_DROP = 70;
const TERMINAL_SIZE = 30;
const TAG_HEIGHT = 30;
const BOTTOM_PAD = 36;
const CLEAR_STATIC = 2;
const CLEAR_LABEL = 4;
// A label's centre line must pass this far from the next station's centre, so it clears a
// pill (radius 14) plus half a label's height.
const CLEAR_PERPENDICULAR = 25.5;
const LABEL_ANGLES = [45, 60, 75];
const DEGREES = 180 / Math.PI;

export type LabelMode = 'rot-start' | 'rot-end' | 'side-start' | 'side-end' | 'above' | 'below';

export interface PlacedLabel {
  mode: LabelMode;
  /** CSS rotation in degrees. */
  angle: number;
  /** Where the label's anchor sits, measured from the station centre. */
  dx: number;
  dy: number;
  lines: string[];
  width: number;
  height: number;
}

/** A dot, or a pill that holds one bullet per connected line along its length. */
export interface StationShape {
  length: number;
  thickness: number;
  /** CSS rotation in degrees. */
  angle: number;
}

export interface PlacedStation {
  /** Unique per element. A stop shares its station id with the same lesson on its home line. */
  key: string;
  station: Station;
  lineId: string;
  role: 'lane' | 'stop' | 'guide';
  /** Express number, for stops. */
  stop?: number;
  x: number;
  y: number;
  shape: StationShape;
  /** Line ids drawn as small bullets inside the pill. Empty means a plain dot. */
  bullets: string[];
  /** Distance along its track. */
  at: number;
  label: PlacedLabel;
  tip: { side: 'top' | 'bottom'; align: 'start' | 'center' | 'end' };
}

export interface PlacedTag {
  lineId: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedTerminal {
  id: 'browser' | 'partner';
  text: string;
  x: number;
  y: number;
  size: number;
  label: { x: number; y: number; width: number; height: number };
}

export interface MapLayout {
  width: number;
  height: number;
  tracks: Array<{ lineId: string; d: string; double: boolean; role: 'lane' | 'trunk' | 'guide' }>;
  feeders: Array<{ lineId: string; d: string }>;
  trunk: { d: string; length: number };
  terminals: PlacedTerminal[];
  tags: PlacedTag[];
  stations: PlacedStation[];
  /** Things that found no clear spot. Empty when the layout is clean. */
  problems: string[];
  /** Everything a label must stay clear of, for tests. */
  obstacles: Obstacle[];
  labelBoxes: LabelBox[];
}

export interface MapInput {
  lines: readonly Line[];
  /** Stations by line id, in riding order. The express entry holds the express folder's pages. */
  stations: Readonly<Record<string, readonly Station[] | undefined>>;
  /** Lessons that carry an express number, in that order. */
  expressStops: readonly Station[];
}

type HeadingClass = 'horizontal' | 'vertical' | 'diagonal';
type Draft = Omit<PlacedStation, 'label' | 'tip'> & { heading: HeadingClass; labelAngle: number };
type LabelBox = { id: string; box: Box };
export type Obstacle = LabelBox | { id: string; capsule: Capsule };

function classify(heading: number): HeadingClass {
  const wrapped = ((heading % Math.PI) + Math.PI) % Math.PI;
  const tolerance = 12 / DEGREES;
  if (wrapped < tolerance || wrapped > Math.PI - tolerance) return 'horizontal';
  if (Math.abs(wrapped - Math.PI / 2) < tolerance) return 'vertical';
  return 'diagonal';
}

// A pill lies along the direction its lane's labels point, so the label of the station before
// it passes clear. On a horizontal lane that is the lane's label angle, rising away from the trunk.
function shapeFor({ bullets, heading, angle }: { bullets: number; heading: HeadingClass; angle: number }): StationShape {
  if (bullets === 0) return { length: DOT_SIZE, thickness: DOT_SIZE, angle: 0 };
  const length = PILL_THICKNESS + (bullets - 1) * BULLET_PITCH;
  return { length, thickness: PILL_THICKNESS, angle: heading === 'horizontal' && bullets > 1 ? angle : 0 };
}

const rectBox = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }): Box => ({
  x,
  y,
  halfWidth: width / 2,
  halfHeight: height / 2,
  angle: 0,
});

const cornerRectBox = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  rectBox({ x: x + width / 2, y: y + height / 2, width, height });

const axisOf = (shape: StationShape): Point => ({ x: Math.cos(shape.angle / DEGREES), y: Math.sin(shape.angle / DEGREES) });

const capsuleOf = ({ x, y, shape }: { x: number; y: number; shape: StationShape }): Capsule => {
  const [axis, half] = [axisOf(shape), (shape.length - shape.thickness) / 2];
  return {
    from: { x: x - axis.x * half, y: y - axis.y * half },
    to: { x: x + axis.x * half, y: y + axis.y * half },
    radius: shape.thickness / 2,
  };
};

// True when the box comes closer than `gap` to the obstacle.
const touches = ({ box, obstacle, gap }: { box: Box; obstacle: Obstacle; gap: number }) =>
  'capsule' in obstacle ? capsuleBoxGap({ capsule: obstacle.capsule, box }) < gap : boxesOverlap({ first: box, second: obstacle.box, gap });

const boundsOfObstacle = (obstacle: Obstacle) =>
  'capsule' in obstacle
    ? boundsOf({
        x: (obstacle.capsule.from.x + obstacle.capsule.to.x) / 2,
        y: (obstacle.capsule.from.y + obstacle.capsule.to.y) / 2,
        halfWidth: Math.abs(obstacle.capsule.to.x - obstacle.capsule.from.x) / 2 + obstacle.capsule.radius,
        halfHeight: Math.abs(obstacle.capsule.to.y - obstacle.capsule.from.y) / 2 + obstacle.capsule.radius,
        angle: 0,
      })
    : boundsOf(obstacle.box);

// How far a station's outline reaches from its centre along a unit direction.
const reach = ({ shape, direction }: { shape: StationShape; direction: Point }) => {
  const axis = axisOf(shape);
  return shape.thickness / 2 + ((shape.length - shape.thickness) / 2) * Math.abs(axis.x * direction.x + axis.y * direction.y);
};

interface LabelOption {
  mode: LabelMode;
  angle: number;
}

const BESIDE_RIGHT_FIRST: LabelOption[] = [
  { mode: 'side-start', angle: 0 },
  { mode: 'side-end', angle: 0 },
];
const BESIDE_LEFT_FIRST = [...BESIDE_RIGHT_FIRST].reverse();
const BELOW_FIRST: LabelOption[] = [
  { mode: 'below', angle: 0 },
  { mode: 'above', angle: 0 },
];
const ABOVE_FIRST = [...BELOW_FIRST].reverse();

// Rotated labels fan away from the trunk first. A station whose own side is blocked flips to the
// trunk side, and the text-ends-at-station forms are the last resort near the map edge.
function rotatedOptions({ labelAngle, direction }: { labelAngle: number; direction: -1 | 1 }): LabelOption[] {
  const angles = _filter(LABEL_ANGLES, (angle) => angle >= labelAngle);
  const build = (mode: 'rot-start' | 'rot-end', sign: -1 | 1) => _map(angles, (angle) => ({ mode, angle: sign * angle }));
  const flipped = -direction as -1 | 1;
  return _flatten([build('rot-start', direction), build('rot-start', flipped), build('rot-end', flipped), build('rot-end', direction)]);
}

function optionsFor({ draft, trunkY }: { draft: Draft; trunkY: number }): LabelOption[] {
  if (draft.heading === 'horizontal') return rotatedOptions({ labelAngle: draft.labelAngle, direction: draft.y < trunkY ? -1 : 1 });
  return draft.x < MAP_WIDTH / 2 ? BESIDE_RIGHT_FIRST : BESIDE_LEFT_FIRST;
}

// The label's anchor offset and its collision box for one option.
function buildLabel({ option, draft, lines }: { option: LabelOption; draft: Draft; lines: string[] }): { label: PlacedLabel; box: Box } {
  const gap = LABEL_GAP + (draft.role === 'guide' ? GUIDE_LABEL_EXTRA : 0);
  const width = widestLine({ lines, fontSize: LABEL_FONT }) + LABEL_PAD * 2;
  const height = lines.length * LABEL_LINE + 2;
  const radians = option.angle / DEGREES;
  const along = { x: Math.cos(radians), y: Math.sin(radians) };
  const stacked = option.mode === 'above' || option.mode === 'below';
  const away: Point =
    option.mode === 'rot-end' || option.mode === 'side-end'
      ? { x: -along.x, y: -along.y }
      : option.mode === 'above'
        ? { x: 0, y: -1 }
        : option.mode === 'below'
          ? { x: 0, y: 1 }
          : along;
  const distance = reach({ shape: draft.shape, direction: away }) + gap;
  const anchor = { x: draft.x + away.x * distance, y: draft.y + away.y * distance };
  const depth = stacked ? height : width;
  return {
    label: { mode: option.mode, angle: option.angle, dx: anchor.x - draft.x, dy: anchor.y - draft.y, lines, width, height },
    box: {
      x: anchor.x + (away.x * depth) / 2,
      y: anchor.y + (away.y * depth) / 2,
      halfWidth: width / 2,
      halfHeight: height / 2,
      angle: stacked ? 0 : radians,
    },
  };
}

// Octilinear route from a lesson on its own line to its stop on the trunk: vertical, diagonal,
// vertical when the stop is nearer than the line is far, otherwise diagonal, flat, diagonal.
function feederPoints({ from, to }: { from: Point; to: Point }): Point[] {
  const [across, down] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
  const [signX, signY] = [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];
  if (across === 0 || down === 0) return [from, to];
  if (down >= across) {
    const before = Math.floor((down - across) / 2);
    const after = down - across - before;
    return [from, { x: from.x, y: from.y + signY * before }, { x: to.x, y: to.y - signY * after }, to];
  }
  const first = Math.floor(down / 2);
  const second = down - first;
  const turn = { x: from.x + signX * first, y: from.y + signY * first };
  return [from, turn, { x: to.x - signX * second, y: turn.y }, to];
}

// Drops zero-length steps, which a rounded path cannot turn.
const withoutRepeats = (points: Point[]) =>
  _filter(points, (point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);

function isClear({ box, obstacles, labelBoxes, id }: { box: Box; obstacles: readonly Obstacle[]; labelBoxes: readonly LabelBox[]; id: string }) {
  const bounds = boundsOf(box);
  if (bounds.minX < 0 || bounds.maxX > MAP_WIDTH || bounds.minY < 0) return false;
  const onObstacle = _some(obstacles, (obstacle) => touches({ box, obstacle, gap: CLEAR_STATIC }));
  const onLabel = _some(labelBoxes, (other) => other.id !== id && boxesOverlap({ first: box, second: other.box, gap: CLEAR_LABEL }));
  return !onObstacle && !onLabel;
}

export function layoutMap({ lines, stations, expressStops }: MapInput): MapLayout {
  const expressLine = _find(lines, (line) => line.style === 'double');
  const trunkPoints = expressLine?.geometry.waypoints ?? [];
  const trunk = roundedPath({ points: trunkPoints, radius: CORNER_RADIUS });
  const trunkY = trunkPoints[0]?.y ?? 0;
  const hasTrunk = trunk.pieces.length > 0;

  const laneLines = _filter(lines, (line) => line !== expressLine && line.geometry.waypoints.length >= 2);
  const lanePaths = new Map(_map(laneLines, (line) => [line.id, roundedPath({ points: line.geometry.waypoints, radius: CORNER_RADIUS })] as const));

  const obstacles: Obstacle[] = [];
  const addChords = ({ id, path, thickness }: { id: string; path: RoundedPath; thickness: number }) =>
    _forEach(pathChords({ path }), (chord, index) => obstacles.push({ id: `${id}:${index}`, box: chordBox({ ...chord, thickness }) }));
  _forEach([...lanePaths], ([id, path]) => addChords({ id: `track:${id}`, path, thickness: TRACK_WIDTH }));
  if (hasTrunk) addChords({ id: 'track:express', path: trunk, thickness: TRUNK_WIDTH });

  const drafts: Draft[] = [];
  const addDraft = (draft: Draft) => {
    drafts.push(draft);
    obstacles.push({ id: `shape:${draft.key}`, capsule: capsuleOf(draft) });
  };

  _forEach(laneLines, (line) => {
    const path = lanePaths.get(line.id) as RoundedPath;
    const own = stations[line.id] ?? [];
    // Tighter lanes get steeper labels so neighbours stay clear.
    const spacing = path.length / Math.max(own.length - 1, 1);
    const labelAngle = _find(LABEL_ANGLES, (angle) => spacing * Math.sin(angle / DEGREES) >= CLEAR_PERPENDICULAR) ?? LABEL_ANGLES[LABEL_ANGLES.length - 1];
    _forEach(evenOffsets({ count: own.length, length: path.length }), (at, index) => {
      const pose = poseAt({ path, at });
      const heading = classify(pose.heading);
      const bullets = [...own[index].connections];
      const direction = pose.y < trunkY ? -1 : 1;
      addDraft({
        key: own[index].id,
        station: own[index],
        lineId: line.id,
        role: 'lane',
        at,
        x: pose.x,
        y: pose.y,
        bullets,
        heading,
        labelAngle,
        shape: shapeFor({ bullets: bullets.length, heading, angle: direction * labelAngle }),
      });
    });
  });

  // Stops sit by express number, so a missing lesson leaves a gap and moves nothing.
  const lastStop = _max(_compact(_map(expressStops, 'express'))) ?? 1;
  const usable = Math.max(0, trunk.length - STOP_INSET * 2);
  const feeders: MapLayout['feeders'] = [];
  _forEach(expressStops, (stop) => {
    if (stop.express === undefined || !hasTrunk) return;
    const at = lastStop <= 1 ? trunk.length / 2 : STOP_INSET + ((stop.express - 1) / (lastStop - 1)) * usable;
    const pose = poseAt({ path: trunk, at });
    addDraft({
      key: `${stop.id}#stop`,
      station: stop,
      lineId: 'express',
      role: 'stop',
      stop: stop.express,
      at,
      x: pose.x,
      y: pose.y,
      bullets: [stop.line],
      heading: 'horizontal',
      labelAngle: LABEL_ANGLES[0],
      shape: shapeFor({ bullets: 1, heading: 'horizontal', angle: 0 }),
    });
    const home = _find(drafts, (draft) => draft.role === 'lane' && draft.station.id === stop.id);
    if (!home) return;
    const path = roundedPath({ points: withoutRepeats(feederPoints({ from: home, to: pose })), radius: FEEDER_RADIUS });
    feeders.push({ lineId: stop.line, d: path.d });
    addChords({ id: `feeder:${stop.id}`, path, thickness: FEEDER_WIDTH });
  });

  // A terminal's name sits on the side its first or last stop's feeder arrives from, so it stays
  // clear of that stop's own label.
  const feederSide = (stop: Draft | undefined): 'above' | 'below' => {
    const home = stop && _find(drafts, (draft) => draft.role === 'lane' && draft.station.id === stop.station.id);
    return home && home.y > trunkY ? 'below' : 'above';
  };
  const stopDrafts = _sortBy(_filter(drafts, { role: 'stop' }), 'stop');
  const terminals = hasTrunk
    ? placeTerminals({ trunk, obstacles, sides: { browser: feederSide(stopDrafts[0]), partner: feederSide(stopDrafts[stopDrafts.length - 1]) } })
    : [];

  const labelBoxes: LabelBox[] = [];
  const problems: string[] = [];
  const labels = new Map<string, PlacedLabel>();
  const placeLabels = (group: readonly Draft[]) =>
    _forEach(group, (draft) => {
      const isStop = draft.role === 'stop';
      const maxChars = isStop ? STOP_LABEL_CHARS : draft.role === 'guide' ? GUIDE_LABEL_CHARS : Infinity;
      const text = wrapLabel({ text: draft.station.title, maxChars });
      const home = _find(drafts, (other) => other.role === 'lane' && other.station.id === draft.station.id);
      const options = isStop ? (home && home.y < trunkY ? BELOW_FIRST : ABOVE_FIRST) : optionsFor({ draft, trunkY });
      const built = _map(options, (option) => buildLabel({ option, draft, lines: text }));
      const clear = _find(built, ({ box }) => isClear({ box, obstacles, labelBoxes, id: draft.key }));
      if (!clear) problems.push(`${draft.key}: label touches something in every position`);
      const chosen = clear ?? built[0];
      labels.set(draft.key, chosen.label);
      labelBoxes.push({ id: draft.key, box: chosen.box });
    });

  // Stops first, so the lanes route around their labels.
  placeLabels(_filter(drafts, { role: 'stop' }));
  placeLabels(_filter(drafts, { role: 'lane' }));

  const tracks: MapLayout['tracks'] = _map([...lanePaths.entries()], ([id, path]) => ({ lineId: id, d: path.d, double: false, role: 'lane' as const }));
  if (hasTrunk) tracks.push({ lineId: 'express', d: trunk.d, double: true, role: 'trunk' });

  const guideStations = stations[expressLine?.id ?? 'express'] ?? [];
  if (hasTrunk && guideStations.length > 0) {
    const bottom = _max(_map([...obstacles, ...labelBoxes], (shape) => boundsOfObstacle(shape).maxY)) ?? trunkY;
    const guideY = bottom + GUIDE_DROP;
    const origin = trunkPoints[0];
    const guide = roundedPath({
      points: [origin, { x: origin.x, y: guideY }, { x: origin.x + GUIDE_LEAD + (guideStations.length - 1) * GUIDE_PITCH, y: guideY }],
      radius: CORNER_RADIUS,
    });
    tracks.push({ lineId: 'express', d: guide.d, double: true, role: 'guide' });
    addChords({ id: 'track:guide', path: guide, thickness: TRUNK_WIDTH });
    _forEach(guideStations, (station, index) => {
      const at = guide.length - (guideStations.length - 1 - index) * GUIDE_PITCH;
      const pose = poseAt({ path: guide, at });
      addDraft({
        key: station.id,
        station,
        lineId: 'express',
        role: 'guide',
        at,
        x: pose.x,
        y: pose.y,
        bullets: [],
        heading: 'horizontal',
        labelAngle: LABEL_ANGLES[0],
        shape: shapeFor({ bullets: 0, heading: 'horizontal', angle: 0 }),
      });
    });
    placeLabels(_filter(drafts, { role: 'guide' }));
  }

  // Line names go last, on the side of the lane that has no labels, near its start.
  const tags: PlacedTag[] = [];
  const addTag = ({ lineId, name, candidates }: { lineId: string; name: string; candidates: Array<(width: number) => Point> }) => {
    const width = 28 + 8 + estimateTextWidth({ text: name, fontSize: 15, weight: 700 }) + 4;
    const blockers = [...obstacles, ...labelBoxes, ..._map(tags, (tag) => ({ id: tag.lineId, box: cornerRectBox(tag) }))];
    const spots = _map(candidates, (candidate) => candidate(width));
    const spot = _find(spots, (candidate) => {
      const box = cornerRectBox({ ...candidate, width, height: TAG_HEIGHT });
      const inside = candidate.x >= 0 && candidate.x + width <= MAP_WIDTH && candidate.y >= 0;
      return inside && !_some(blockers, (blocker) => touches({ box, obstacle: blocker, gap: CLEAR_LABEL }));
    });
    if (!spot) problems.push(`${lineId}: line name has no clear spot`);
    tags.push({ lineId, name, ...(spot ?? spots[0]), width, height: TAG_HEIGHT });
  };
  _forEach(laneLines, (line) => {
    const first = _find(drafts, (draft) => draft.role === 'lane' && draft.lineId === line.id);
    if (!first) return;
    // Labels fan away from the trunk, so the free side faces it. Slide along the lane until clear.
    const towardTrunk = first.y < trunkY ? 1 : -1;
    const { minY, maxY } = boundsOfObstacle({ id: first.key, capsule: capsuleOf(first) });
    const freeY = towardTrunk > 0 ? maxY + 8 : minY - 8 - TAG_HEIGHT;
    const otherY = towardTrunk > 0 ? minY - 8 - TAG_HEIGHT : maxY + 8;
    const goesRight = first.x < MAP_WIDTH / 2;
    addTag({
      lineId: line.id,
      name: line.name,
      candidates: [
        ..._flatMap([freeY, otherY], (spotY) =>
          _times(8, (step) => (width: number) => ({
            x: goesRight ? first.x - 12 + step * 40 : first.x + 12 - width - step * 40,
            y: spotY,
          })),
        ),
        (width) => ({ x: first.x - 26 - width, y: first.y - TAG_HEIGHT / 2 }),
      ],
    });
  });
  const guideFirst = _filter(drafts, { role: 'guide' })[0];
  if (guideFirst) {
    addTag({
      lineId: 'express',
      name: expressLine?.name ?? 'Express route',
      candidates: [() => ({ x: guideFirst.x - 12, y: guideFirst.y - 36 - TAG_HEIGHT })],
    });
  }

  const reaches = _map([...obstacles, ...labelBoxes, ..._map(tags, (tag) => ({ id: tag.lineId, box: cornerRectBox(tag) }))], boundsOfObstacle);
  const stationsOut: PlacedStation[] = _map(drafts, ({ heading: _heading, labelAngle: _labelAngle, ...draft }) => ({
    ...draft,
    label: labels.get(draft.key) as PlacedLabel,
    tip: {
      side: draft.y < 150 ? 'bottom' : 'top',
      align: draft.x < 170 ? 'start' : draft.x > MAP_WIDTH - 170 ? 'end' : 'center',
    },
  }));

  return {
    width: MAP_WIDTH,
    height: Math.ceil((_max(_map(reaches, 'maxY')) ?? 0) + BOTTOM_PAD),
    tracks,
    feeders,
    trunk: { d: trunk.d, length: trunk.length },
    terminals,
    tags,
    stations: stationsOut,
    problems,
    obstacles,
    labelBoxes,
  };
}

function placeTerminals({
  trunk,
  obstacles,
  sides,
}: {
  trunk: RoundedPath;
  obstacles: Obstacle[];
  sides: Record<PlacedTerminal['id'], 'above' | 'below'>;
}): PlacedTerminal[] {
  const specs = [
    { id: 'browser' as const, text: 'Your browser', pose: poseAt({ path: trunk, at: 0 }) },
    { id: 'partner' as const, text: 'Partner API', pose: poseAt({ path: trunk, at: trunk.length }) },
  ];
  return _map(specs, ({ id, text, pose }) => {
    const width = estimateTextWidth({ text, fontSize: LABEL_FONT, weight: 700 }) + LABEL_PAD * 2;
    const offset = TERMINAL_SIZE / 2 + LABEL_GAP;
    const y = sides[id] === 'above' ? pose.y - offset - LABEL_LINE : pose.y + offset;
    const label = { x: pose.x - width / 2, y, width, height: LABEL_LINE };
    obstacles.push({ id: `terminal:${id}`, box: rectBox({ x: pose.x, y: pose.y, width: TERMINAL_SIZE, height: TERMINAL_SIZE }) });
    obstacles.push({ id: `terminal-label:${id}`, box: cornerRectBox(label) });
    return { id, text, x: pose.x, y: pose.y, size: TERMINAL_SIZE, label };
  });
}

/** Everything in a finished layout that touches something else. Empty means the map is clean. */
export function findOverlaps(layout: MapLayout): string[] {
  const outOfBounds = _flatMap(layout.labelBoxes, ({ id, box }) => {
    const bounds = boundsOf(box);
    return bounds.minX < 0 || bounds.maxX > layout.width || bounds.minY < 0 || bounds.maxY > layout.height ? [`${id}: label leaves the map`] : [];
  });
  const labelsOnThings = _flatMap(layout.labelBoxes, ({ id, box }) =>
    _compact(
      _map(layout.obstacles, (obstacle) => (touches({ box, obstacle, gap: 0 }) ? `${id}: label touches ${obstacle.id}` : undefined)),
    ),
  );
  const sorted = _sortBy(layout.labelBoxes, 'id');
  const labelsOnLabels = _flatMap(sorted, (first, index) =>
    _compact(
      _map(sorted.slice(index + 1), (second) =>
        boxesOverlap({ first: first.box, second: second.box }) ? `${first.id}: label touches the label of ${second.id}` : undefined,
      ),
    ),
  );
  return [...outOfBounds, ...labelsOnThings, ...labelsOnLabels];
}
